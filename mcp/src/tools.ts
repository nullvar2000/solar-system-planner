import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { ProjectConfig } from '@solar/core'
import type { ApiClient } from './api'
import { KINDS, KIND_PATH, type Kind } from './kinds'
import { specsByKind, similarQuerySchema } from './schemas'
import { findSimilar } from './similar'
import {
  DesignContext,
  StringArgs,
  applyPlacement,
  applyRemoveDevice,
  applyString,
  applyUnwire,
  applyWire,
  summarize
} from './design'

const kindSchema = z.enum(KINDS).describe('Which catalog the row lives in')

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] }
}

function fail(err: unknown) {
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `solar API error: ${err instanceof Error ? err.message : String(err)}` }]
  }
}

function badSpecs(err: z.ZodError) {
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: `specs do not match the selected kind: ${err.issues
          .map((i) => `${i.path.join('.') || 'specs'}: ${i.message}`)
          .join('; ')}`
      }
    ]
  }
}

// Validation problems with the caller's arguments (not an API failure).
function toolError(text: string) {
  return { isError: true, content: [{ type: 'text' as const, text }] }
}

// Wrap a handler so API failures become tool errors instead of crashes.
function guarded(fn: () => Promise<ReturnType<typeof ok>>) {
  return fn().catch(fail)
}

export function registerCatalogTools(server: McpServer, api: ApiClient): void {
  server.registerTool(
    'catalog.list',
    {
      title: 'List catalog entries',
      description: 'List every row in one solar equipment catalog (panels, inverters, batteries, charge controllers, DC-DC converters).',
      inputSchema: { kind: kindSchema }
    },
    async ({ kind }) => guarded(async () => ok(await api.get(KIND_PATH[kind as Kind])))
  )

  server.registerTool(
    'catalog.get',
    {
      title: 'Get one catalog entry',
      description: 'Fetch a single catalog row by id.',
      inputSchema: { kind: kindSchema, id: z.number().int().positive() }
    },
    async ({ kind, id }) => guarded(async () => ok(await api.get(`${KIND_PATH[kind as Kind]}/${id}`)))
  )

  server.registerTool(
    'catalog.find_similar',
    {
      title: 'Dedup guard before adding',
      description:
        'Search a catalog for rows that plausibly describe the same product as the given specs ' +
        '(rating within 10%, or manufacturer AND model text agreeing). ALWAYS call this before ' +
        'catalog.add when adding a real-world product; if a match appears, confirm with the user ' +
        'or update the existing row instead of adding a duplicate.',
      inputSchema: { kind: kindSchema, query: similarQuerySchema }
    },
    async ({ kind, query }) =>
      guarded(async () => {
        const rows = (await api.get(KIND_PATH[kind as Kind])) as Record<string, unknown>[]
        const matches = findSimilar(kind as Kind, query, Array.isArray(rows) ? rows : [])
        return ok({ count: matches.length, matches })
      })
  )

  server.registerTool(
    'catalog.add',
    {
      title: 'Add catalog entry',
      description:
        'Add a new equipment row. Fill specs from the product listing/datasheet; never guess ' +
        'electrical numbers — ask the user for anything missing. Use catalog.manufacturers first ' +
        'so brand spelling matches existing rows, and catalog.find_similar first to avoid duplicates.',
      inputSchema: {
        kind: kindSchema,
        specs: z.union([
          specsByKind.panel,
          specsByKind.inverter,
          specsByKind.battery,
          specsByKind['charge-controller'],
          specsByKind['dc-converter']
        ])
      }
    },
    async ({ kind, specs }) => {
      const parsed = specsByKind[kind as Kind].safeParse(specs)
      if (!parsed.success) return badSpecs(parsed.error)
      return guarded(async () => ok(await api.send(KIND_PATH[kind as Kind], 'POST', parsed.data)))
    }
  )

  server.registerTool(
    'catalog.update',
    {
      title: 'Replace catalog entry',
      description:
        'Full replacement (PUT semantics) of an existing row. Fetch it with catalog.get, modify, send back.',
      inputSchema: {
        kind: kindSchema,
        id: z.number().int().positive(),
        specs: z.union([
          specsByKind.panel,
          specsByKind.inverter,
          specsByKind.battery,
          specsByKind['charge-controller'],
          specsByKind['dc-converter']
        ])
      }
    },
    async ({ kind, id, specs }) => {
      const parsed = specsByKind[kind as Kind].safeParse(specs)
      if (!parsed.success) return badSpecs(parsed.error)
      return guarded(async () => ok(await api.send(`${KIND_PATH[kind as Kind]}/${id}`, 'PUT', parsed.data)))
    }
  )

  server.registerTool(
    'catalog.delete',
    {
      title: 'Delete catalog entry',
      description: 'Delete a catalog row. Confirm with the user first — placed devices may reference it.',
      inputSchema: { kind: kindSchema, id: z.number().int().positive() }
    },
    async ({ kind, id }) =>
      guarded(async () => ok(await api.send(`${KIND_PATH[kind as Kind]}/${id}`, 'DELETE')))
  )

  server.registerTool(
    'catalog.manufacturers',
    {
      title: 'Known manufacturer names',
      description:
        'The current manufacturer vocabulary (distinct names across all catalogs, sorted). ' +
        'Reuse an existing spelling when adding a product from a brand already in use.',
      inputSchema: {}
    },
    async () => guarded(async () => ok(await api.get('/manufacturers')))
  )

  server.registerTool(
    'projects.list',
    {
      title: 'List projects',
      description: 'List saved designs (id, name, timestamps), newest first.',
      inputSchema: {}
    },
    async () => guarded(async () => ok(await api.get('/projects')))
  )

  server.registerTool(
    'projects.get',
    {
      title: 'Read a project',
      description:
        'Fetch one saved design with its config parsed: version, placed devices, connections, loads, pxPerFt.',
      inputSchema: { id: z.number().int().positive() }
    },
    async ({ id }) =>
      guarded(async () => {
        const row = (await api.get(`/projects/${id}`)) as Record<string, unknown>
        // The real API stores the design as a JSON string in config_json;
        // accept an already-parsed config too.
        const raw = row.config_json ?? row.config
        return ok({ ...row, config: typeof raw === 'string' ? JSON.parse(raw) : raw })
      })
  )

  server.registerTool(
    'projects.create',
    {
      title: 'Create empty project',
      description: 'Create a new empty design with the given name. Returns the project row including its id.',
      inputSchema: { name: z.string().min(1) }
    },
    async ({ name }) =>
      guarded(async () =>
        ok(
          await api.send('/projects', 'POST', {
            name,
            config: { version: 2, devices: [], connections: [], loads: [], pxPerFt: 10 }
          })
        )
      )
  )
}

const deviceKindSchema = z.enum([
  'panel',
  'inverter',
  'charge-controller',
  'dc-converter',
  'battery',
  'busbar',
  'combiner',
  'breaker'
])

const terminalRefSchema = z.object({
  deviceId: z.string().describe('Placed device id like "dev-3" (see projects.get / projects.place)')
})

// Design tools load the saved config, mutate it through @solar/core semantics,
// then write back with an optimistic concurrency token so a concurrent browser
// edit (or a second agent call) can't silently clobber either one.
export function registerProjectDesignTools(server: McpServer, api: ApiClient): void {
  async function loadProject(id: number) {
    const row = (await api.get(`/projects/${id}`)) as Record<string, unknown>
    const raw = row.config_json ?? row.config
    const config = (typeof raw === 'string' ? JSON.parse(raw) : raw) as ProjectConfig
    if (!config || config.version !== 2 || !Array.isArray(config.devices)) {
      throw new Error('unsupported project config (expected version 2)')
    }
    return { config, name: String(row.name ?? ''), token: String(row.updated_at ?? '') }
  }

  async function loadContext(): Promise<DesignContext> {
    const [panels, inverters, controllers, converters, batteries] = await Promise.all([
      api.get('/panels') as Promise<unknown[]>,
      api.get('/inverters') as Promise<unknown[]>,
      api.get('/charge-controllers') as Promise<unknown[]>,
      api.get('/dc-converters') as Promise<unknown[]>,
      api.get('/batteries') as Promise<unknown[]>
    ])
    return {
      panels: panels as DesignContext['panels'],
      inverters: inverters as DesignContext['inverters'],
      controllers: controllers as DesignContext['controllers'],
      converters: converters as DesignContext['converters'],
      batteries: batteries as DesignContext['batteries']
    }
  }

  async function saveProject(id: number, name: string, config: ProjectConfig, token: string) {
    // The PUT route 409s if updated_at moved since we read it.
    return api.send(`/projects/${id}`, 'PUT', { name, config, expected_updated_at: token })
  }

  function mutationResult(config: ProjectConfig, ctx: DesignContext, extra: Record<string, unknown>) {
    return ok({ ...extra, summary: summarize(config, ctx) })
  }

  server.registerTool(
    'projects.place',
    {
      title: 'Place a device on the canvas',
      description:
        'Add a placed device to a project. refId is the catalog row id (required for panel/inverter/' +
        'charge-controller/dc-converter). Position is auto-laid-out unless x/y are given. Returns the new device ' +
        'and an updated design summary. This is the ONLY way to place devices — never hand-write config_json.',
      inputSchema: {
        projectId: z.number().int().positive(),
        kind: deviceKindSchema,
        refId: z
          .number()
          .int()
          .positive()
          .nullable()
          .optional()
          .describe('Catalog row id; null for busbar/combiner/breaker'),
        x: z.number().optional(),
        y: z.number().optional(),
        combinerInputs: z.number().int().min(1).max(12).optional()
      }
    },
    async ({ projectId, kind, refId, x, y, combinerInputs }) =>
      guarded(async () => {
        const { config, name, token } = await loadProject(projectId)
        const ctx = await loadContext()
        const placed = applyPlacement(config, kind, refId ?? null, ctx, { x, y, combinerInputs })
        if (!placed.ok) return toolError(placed.errors.join('; '))
        await saveProject(projectId, name, config, token)
        return mutationResult(config, ctx, { placed: placed.device })
      })
  )

  server.registerTool(
    'projects.wire',
    {
      title: 'Connect two terminals with a wire',
      description:
        'Add a wire between two placed-device terminals. Validates terminal ids exist, polarity is legal ' +
        '(AC only pairs AC/any; DC any-to-any: series +->-, parallel +->+), and each terminal is under its ' +
        'wire cap. Terminal ids: panels use +/-, inverters pv0+/pv0-.../bat+/bat-/ac, controllers ' +
        'pv+/pv-/bat+/bat-, DC-DC converters in+/in-/out+/out-, busbars bus+/bus-. Returns the connection and ' +
        'the new summary. Prefer projects.string for a whole series run.',
      inputSchema: {
        projectId: z.number().int().positive(),
        from: terminalRefSchema.extend({ terminal: z.string() }),
        to: terminalRefSchema.extend({ terminal: z.string() })
      }
    },
    async ({ projectId, from, to }) =>
      guarded(async () => {
        const { config, name, token } = await loadProject(projectId)
        const ctx = await loadContext()
        const wired = applyWire(config, from, to, ctx)
        if (!wired.ok) return toolError(wired.errors.join('; '))
        await saveProject(projectId, name, config, token)
        return mutationResult(config, ctx, { connected: wired.connection })
      })
  )

  server.registerTool(
    'projects.string',
    {
      title: 'Wire a series string into an inverter/controller',
      description:
        'The main build verb. Places panels (fromCatalog: {refId,count}) or uses already-placed panelIds, ' +
        'wires them in a series string, and terminates it at an inverter MPPT input, a charge-controller ' +
        'PV input, or a DC-DC converter input — atomically. destinationDeviceId is a placed inverter/' +
        'controller/converter (place it first with projects.place). Returns placed + connected ids and the ' +
        'design summary.',
      inputSchema: {
        projectId: z.number().int().positive(),
        destinationDeviceId: z.string().describe('Placed inverter, charge-controller or DC-DC converter device id'),
        input: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe('Inverter MPPT input index (0-based). Ignored for controllers'),
        fromCatalog: z
          .object({ refId: z.number().int().positive(), count: z.number().int().min(1).max(40) })
          .optional(),
        panelIds: z.array(z.string()).optional()
      }
    },
    async ({ projectId, destinationDeviceId, input, fromCatalog, panelIds }) =>
      guarded(async () => {
        const { config, name, token } = await loadProject(projectId)
        const ctx = await loadContext()
        const args: StringArgs = { destinationDeviceId, input, fromCatalog, panelIds }
        const strung = applyString(config, args, ctx)
        if (!strung.ok) return toolError(strung.errors.join('; '))
        await saveProject(projectId, name, config, token)
        return mutationResult(config, ctx, { placed: strung.placedIds, connected: strung.connectionIds })
      })
  )

  server.registerTool(
    'projects.unwire',
    {
      title: 'Remove a wire',
      description: 'Delete a connection by its id (see projects.get).',
      inputSchema: { projectId: z.number().int().positive(), connectionId: z.string() }
    },
    async ({ projectId, connectionId }) =>
      guarded(async () => {
        const { config, name, token } = await loadProject(projectId)
        const ctx = await loadContext()
        const done = applyUnwire(config, connectionId)
        if (!done.ok) return toolError(done.errors.join('; '))
        await saveProject(projectId, name, config, token)
        return mutationResult(config, ctx, { removed: connectionId })
      })
  )

  server.registerTool(
    'projects.remove',
    {
      title: 'Remove a placed device',
      description: 'Delete a placed device and every wire touching it (see projects.get).',
      inputSchema: { projectId: z.number().int().positive(), deviceId: z.string() }
    },
    async ({ projectId, deviceId }) =>
      guarded(async () => {
        const { config, name, token } = await loadProject(projectId)
        const ctx = await loadContext()
        const done = applyRemoveDevice(config, deviceId)
        if (!done.ok) return toolError(done.errors.join('; '))
        await saveProject(projectId, name, config, token)
        return mutationResult(config, ctx, { removed: deviceId, removedWires: done.removedWires })
      })
  )

  server.registerTool(
    'projects.validate',
    {
      title: 'Validate a design',
      description:
        'Run the full electrical model over the saved design without changing it: strings/groups, shorts, ' +
        'circuit warnings, and per-inverter/controller checks (cold Voc, Vmp, current, power, battery bank). ' +
        'Read-only — call it after edits to see if the system is sound.',
      inputSchema: { projectId: z.number().int().positive() }
    },
    async ({ projectId }) =>
      guarded(async () => {
        const { config } = await loadProject(projectId)
        const ctx = await loadContext()
        return ok(summarize(config, ctx))
      })
  )
}
