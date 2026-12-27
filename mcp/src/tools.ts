import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { ApiClient } from './api'
import { KINDS, KIND_PATH, type Kind } from './kinds'
import { specsByKind, similarQuerySchema } from './schemas'
import { findSimilar } from './similar'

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

// Wrap a handler so API failures become tool errors instead of crashes.
function guarded(fn: () => Promise<ReturnType<typeof ok>>) {
  return fn().catch(fail)
}

export function registerCatalogTools(server: McpServer, api: ApiClient): void {
  server.registerTool(
    'catalog.list',
    {
      title: 'List catalog entries',
      description: 'List every row in one solar equipment catalog (panels, inverters, batteries, charge controllers).',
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
          specsByKind['charge-controller']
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
          specsByKind['charge-controller']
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
