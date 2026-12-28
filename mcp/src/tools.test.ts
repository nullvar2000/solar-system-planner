import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import type { ApiClient, Row } from './api'
import { createMcpServer } from './server'

// In-memory stand-in for the solar REST API with the same semantics as
// httpApiClient, including throwing on the 200-with-{error} not-found body.
class FakeApi implements ApiClient {
  private stores: Record<string, Row[]> = {
    '/panels': [],
    '/inverters': [],
    '/batteries': [],
    '/charge-controllers': [],
    '/dc-converters': [],
    '/projects': []
  }
  private nextId = 100

  constructor(seed: Partial<Record<string, Row[]>> = {}) {
    for (const [path, rows] of Object.entries(seed)) {
      if (rows) this.stores[path]?.push(...rows)
    }
  }

  private static unwrap<T>(data: T): T {
    if (data && typeof data === 'object' && !Array.isArray(data) && 'error' in data) {
      throw new Error(String((data as { error: unknown }).error))
    }
    return data
  }

  async get<T>(path: string): Promise<T> {
    if (path === '/manufacturers') {
      const names = new Set<string>()
      for (const rows of Object.values(this.stores))
        for (const r of rows) if (typeof r.manufacturer === 'string') names.add(r.manufacturer)
      return FakeApi.unwrap([...names].sort().map((name) => ({ name })) as T)
    }
    const [base, id] = this.split(path)
    if (id === undefined) return FakeApi.unwrap(this.stores[base] as T)
    const found = this.stores[base]?.find((r) => r.id === Number(id))
    return FakeApi.unwrap((found ?? { error: 'Not found' }) as T)
  }

  async send<T>(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<T> {
    const [base, id] = this.split(path)
    const store = this.stores[base]
    if (method === 'POST') {
      const b = body as Row
      const row =
        base === '/projects'
          ? { id: this.nextId++, name: b.name, config_json: JSON.stringify(b.config), updated_at: `rev-${this.nextId}` }
          : { id: this.nextId++, ...b }
      store.push(row)
      return FakeApi.unwrap(row as T)
    }
    const idx = store.findIndex((r) => r.id === Number(id))
    if (idx < 0) return FakeApi.unwrap({ error: 'Not found' } as T)
    if (method === 'PUT') {
      const b = body as Row
      if (base === '/projects') {
        const expected = (b as { expected_updated_at?: string }).expected_updated_at
        if (expected !== undefined && store[idx].updated_at !== expected) {
          return FakeApi.unwrap({ error: 'Project changed since it was read — reload before writing' } as T)
        }
        store[idx] = { ...store[idx], name: b.name, config_json: JSON.stringify(b.config), updated_at: `rev-${this.nextId++}` }
        return FakeApi.unwrap(store[idx] as T)
      }
      store[idx] = { id: Number(id), ...(body as Row) }
      return FakeApi.unwrap(store[idx] as T)
    }
    store.splice(idx, 1)
    return FakeApi.unwrap({ success: true } as T)
  }

  private split(path: string): [string, string | undefined] {
    const parts = path.split('/')
    return parts.length > 2 ? [`/${parts[1]}`, parts[2]] : [path, undefined]
  }
}

async function connectedClient(api: ApiClient): Promise<Client> {
  const server = createMcpServer(api)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '0.0.0' })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  return client
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const res = await client.callTool({ name, arguments: args })
  const text = (res.content as { type: string; text: string }[])[0].text
  return { isError: res.isError === true, text, data: res.isError ? undefined : JSON.parse(text) }
}

const panelSpecs = {
  manufacturer: 'Victron',
  model: 'SPS 100',
  vmp: 18,
  imp: 5.5,
  voc: 21.5,
  isc: 5.9,
  pmax: 100,
  width: 48,
  height: 21,
  price: 120
}

describe('solar mcp catalog tools', () => {
  it('exposes the planned tool surface', async () => {
    const client = await connectedClient(new FakeApi())
    const names = (await client.listTools()).tools.map((t) => t.name)
    expect(names).toEqual([
      'catalog.list',
      'catalog.get',
      'catalog.find_similar',
      'catalog.add',
      'catalog.update',
      'catalog.delete',
      'catalog.manufacturers',
      'projects.list',
      'projects.get',
      'projects.create',
      'projects.place',
      'projects.wire',
      'projects.string',
      'projects.unwire',
      'projects.remove',
      'projects.validate'
    ])
  })

  it('adds, reads, updates and deletes a panel', async () => {
    const client = await connectedClient(new FakeApi())
    const added = await call(client, 'catalog.add', { kind: 'panel', specs: panelSpecs })
    expect(added.data.id).toBeGreaterThanOrEqual(100)

    const list = await call(client, 'catalog.list', { kind: 'panel' })
    expect(list.data).toHaveLength(1)

    const got = await call(client, 'catalog.get', { kind: 'panel', id: added.data.id })
    expect(got.data.model).toBe('SPS 100')

    const upd = await call(client, 'catalog.update', {
      kind: 'panel',
      id: added.data.id,
      specs: { ...panelSpecs, price: 95 }
    })
    expect(upd.data.price).toBe(95)

    const del = await call(client, 'catalog.delete', { kind: 'panel', id: added.data.id })
    expect(del.data).toEqual({ success: true })
    const after = await call(client, 'catalog.list', { kind: 'panel' })
    expect(after.data).toHaveLength(0)
  })

  it('rejects specs that do not match the selected kind', async () => {
    const client = await connectedClient(new FakeApi())
    const res = await call(client, 'catalog.add', { kind: 'inverter', specs: panelSpecs })
    expect(res.isError).toBe(true)
    expect(res.text).toContain('specs do not match the selected kind')
  })

  it('surfaces not-found from the API as a tool error', async () => {
    const client = await connectedClient(new FakeApi())
    const res = await call(client, 'catalog.delete', { kind: 'panel', id: 99 })
    expect(res.isError).toBe(true)
    expect(res.text).toContain('Not found')
  })

  it('find_similar dedups before add', async () => {
    const client = await connectedClient(new FakeApi())
    await call(client, 'catalog.add', { kind: 'panel', specs: panelSpecs })
    const res = await call(client, 'catalog.find_similar', {
      kind: 'panel',
      query: { manufacturer: 'Victron', pmax: 100 }
    })
    expect(res.data.count).toBe(1)
    expect(res.data.matches[0].row.model).toBe('SPS 100')
  })

  it('feeds the manufacturer vocabulary', async () => {
    const client = await connectedClient(new FakeApi())
    await call(client, 'catalog.add', { kind: 'panel', specs: panelSpecs })
    await call(client, 'catalog.add', {
      kind: 'battery',
      specs: { manufacturer: 'Victron', model: 'Li 100', chemistry: 'LiFePO4', nominal_v: 12, capacity_ah: 100 }
    })
    const res = await call(client, 'catalog.manufacturers', {})
    expect(res.data).toEqual([{ name: 'Victron' }])
  })

  it('creates an empty project with the client-compatible config and reads it back parsed', async () => {
    const client = await connectedClient(new FakeApi())
    const created = await call(client, 'projects.create', { name: 'off-grid cabin' })
    expect(created.data.name).toBe('off-grid cabin')

    // FakeApi stores the POST body directly; the real API stringifies it into
    // config_json — projects.get must parse both shapes.
    const got = await call(client, 'projects.get', { id: created.data.id })
    expect(got.data.config).toEqual({
      version: 2,
      devices: [],
      connections: [],
      loads: [],
      pxPerFt: 10
    })
  })
})

describe('solar mcp design tools', () => {
  const seeded = () =>
    new FakeApi({
      '/panels': [
        {
          id: 1,
          manufacturer: 'Seraphim Solar',
          model: 'SRP-450',
          vmp: 29.81,
          imp: 15.1,
          voc: 35.78,
          isc: 15.9,
          pmax: 450,
          temp_coeff_v: -0.0025,
          temp_coeff_i: 0.00046,
          width: 69.37,
          height: 44.65,
          price: 162
        }
      ],
      '/inverters': [
        {
          id: 2,
          manufacturer: 'Generic',
          model: '5kW',
          mppt_min_v: 100,
          mppt_max_v: 450,
          max_input_a: 25,
          max_power_w: 5000,
          max_pv_inputs: 2,
          battery_voltage: 0,
          price: 2200
        }
      ]
    })

  async function demoProject(client: Client): Promise<{ pid: number; invDev: string }> {
    const proj = await call(client, 'projects.create', { name: 'demo' })
    const place = await call(client, 'projects.place', { projectId: proj.data.id, kind: 'inverter', refId: 2 })
    if (place.isError) throw new Error(place.text)
    return { pid: proj.data.id, invDev: place.data.placed.id }
  }

  it('places devices with dev-N ids, catalog sizing and auto-layout', async () => {
    const client = await connectedClient(seeded())
    const { pid } = await demoProject(client)
    const panel = await call(client, 'projects.place', { projectId: pid, kind: 'panel', refId: 1 })
    expect(panel.data.placed.id).toBe('dev-2')
    // catalog inches x SCALE (1.5)
    expect(Math.round(panel.data.placed.width)).toBe(104)
    expect(panel.data.placed.x).toBeGreaterThan(0)

    const bad = await call(client, 'projects.place', { projectId: pid, kind: 'inverter', refId: 999 })
    expect(bad.isError).toBe(true)
    expect(bad.text).toContain('not a known inverter catalog id')
  })

  it('wires six panels into MPPT 1 and validates green', async () => {
    const client = await connectedClient(seeded())
    const { pid, invDev } = await demoProject(client)

    const strung = await call(client, 'projects.string', {
      projectId: pid,
      destinationDeviceId: invDev,
      fromCatalog: { refId: 1, count: 6 }
    })
    expect(strung.isError).toBe(false)
    expect(strung.data.placed).toHaveLength(6)
    expect(strung.data.connected).toHaveLength(7) // 5 series legs + 2 string ends

    const s = strung.data.summary
    expect(s.strings).toEqual([
      { group: 'Group 1', panels: 6, series: 6, parallel: 1, destination: 'INV-1 · MPPT 1' }
    ])
    expect(s.shorts).toEqual([])

    const val = await call(client, 'projects.validate', { projectId: pid })
    const invCheck = val.data.validations.find((v: { device: string }) => v.device === 'INV-1')
    expect(invCheck.status).toBe('ok')
    const detail = invCheck.checks.find((c: { label: string }) => c.label === 'MPPT 1').detail
    // Voc 35.78 x 1.0875 (cold -10C at -0.25%/C) x 6 = 233.5; Vmp 178.9; 15.1A
    expect(detail).toContain('Voc 233.5V')
    expect(detail).toContain('Vmp 178.9V')
    // the idle second MPPT should be flagged
    expect(s.warnings.some((w: string) => w.includes('MPPT 2'))).toBe(true)
    expect(invCheck.checks.find((c: { label: string }) => c.label === 'MPPT 1').issues).toBeUndefined()
  })

  it('surfaces limit reasons in validate issues', async () => {
    const client = await connectedClient(seeded())
    const { pid, invDev } = await demoProject(client)
    // 12 x 35.78V cold-Voc (x1.0875) = 466.9V > the 450V MPPT ceiling
    const strung = await call(client, 'projects.string', {
      projectId: pid,
      destinationDeviceId: invDev,
      fromCatalog: { refId: 1, count: 12 }
    })
    expect(strung.isError).toBe(false)

    const val = await call(client, 'projects.validate', { projectId: pid })
    const invCheck = val.data.validations.find((v: { device: string }) => v.device === 'INV-1')
    const mppt = invCheck.checks.find((c: { label: string }) => c.label === 'MPPT 1')
    expect(mppt.status).toBe('fail')
    expect(mppt.issues).toContain('Cold Voc 466.9V exceeds the 450V max')
  })

  it('is atomic: a failed string leaves the project untouched', async () => {
    const client = await connectedClient(seeded())
    const { pid, invDev } = await demoProject(client)
    await call(client, 'projects.string', { projectId: pid, destinationDeviceId: invDev, fromCatalog: { refId: 1, count: 3 } })

    const dup = await call(client, 'projects.string', {
      projectId: pid,
      destinationDeviceId: invDev,
      input: 0, // already occupied
      fromCatalog: { refId: 1, count: 2 }
    })
    expect(dup.isError).toBe(true)

    const after = await call(client, 'projects.get', { id: pid })
    expect(after.data.config.devices).toHaveLength(4) // inverter + 3 panels, no new ones
    expect(after.data.config.connections).toHaveLength(4)
  })

  it('enforces polarity rules on wires', async () => {
    const client = await connectedClient(seeded())
    const { pid, invDev } = await demoProject(client)
    const p1 = await call(client, 'projects.place', { projectId: pid, kind: 'panel', refId: 1 })
    const res = await call(client, 'projects.wire', {
      projectId: pid,
      from: { deviceId: p1.data.placed.id, terminal: '+' },
      to: { deviceId: invDev, terminal: 'ac' }
    })
    expect(res.isError).toBe(true)
    expect(res.text).toContain('polarity rule violated')
  })

  it('rejects terminals that do not exist and lists valid ones', async () => {
    const client = await connectedClient(seeded())
    const { pid } = await demoProject(client)
    const res = await call(client, 'projects.wire', {
      projectId: pid,
      from: { deviceId: 'dev-1', terminal: 'pv5+' },
      to: { deviceId: 'dev-1', terminal: 'pv0-' }
    })
    expect(res.isError).toBe(true)
    expect(res.text).toContain('has no terminal "pv5+"')
    expect(res.text).toContain('pv1-')
  })

  it('routes a high-Voc array through a DC-DC converter into a low-V MPPT', async () => {
    const api = seeded()
    await api.send('/dc-converters', 'POST', {
      id: 7,
      manufacturer: 'Generic',
      model: 'Step-down 4000W',
      min_input_v: 30,
      max_input_v: 300,
      max_input_a: 20,
      output_min_v: 45,
      output_max_v: 60,
      max_output_a: 60,
      max_power_w: 4000,
      efficiency: 0.96,
      price: 350
    })
    await api.send('/inverters', 'POST', {
      id: 8,
      manufacturer: 'PowerStation',
      model: '60V PV in',
      mppt_min_v: 12,
      mppt_max_v: 70,
      max_input_a: 60,
      max_power_w: 3000,
      max_pv_inputs: 1,
      battery_voltage: 0,
      price: 1000
    })
    const client = await connectedClient(api)

    const proj = await call(client, 'projects.create', { name: 'converter demo' })
    const pid = proj.data.id
    const inv = await call(client, 'projects.place', { projectId: pid, kind: 'inverter', refId: 8 })
    const conv = await call(client, 'projects.place', { projectId: pid, kind: 'dc-converter', refId: 7 })
    const convDev = conv.data.placed.id

    // 6-panel 6S string terminates at the converter input (high-V side)
    const strung = await call(client, 'projects.string', {
      projectId: pid,
      destinationDeviceId: convDev,
      fromCatalog: { refId: 1, count: 6 }
    })
    expect(strung.isError).toBe(false)
    expect(strung.data.summary.strings[0].destination).toBe('DCDC-2 · in')

    // converter output feeds the power station's low-V MPPT
    const w1 = await call(client, 'projects.wire', {
      projectId: pid,
      from: { deviceId: convDev, terminal: 'out+' },
      to: { deviceId: inv.data.placed.id, terminal: 'pv0+' }
    })
    expect(w1.isError).toBe(false)
    const w2 = await call(client, 'projects.wire', {
      projectId: pid,
      from: { deviceId: convDev, terminal: 'out-' },
      to: { deviceId: inv.data.placed.id, terminal: 'pv0-' }
    })
    expect(w2.isError).toBe(false)

    const val = await call(client, 'projects.validate', { projectId: pid })

    // The converter validates its own input window and reports its output spec.
    const convCheck = val.data.validations.find((v: { device: string }) => v.device === 'DCDC-2')
    expect(convCheck.status).toBe('ok')
    expect(convCheck.checks.find((c: { label: string }) => c.label === 'Voc (cold -10°C)').detail)
      .toContain('233.5V')

    // The inverter sees the transformed electricals: regulated 60V bus,
    // W_out(2700.8 × 0.96) / 60V = 43.2A — not the raw 179V / 15.1A string.
    const invCheck = val.data.validations.find((v: { device: string }) => v.device === 'INV-1')
    expect(invCheck.status).toBe('ok')
    const mppt = invCheck.checks.find((c: { label: string }) => c.label === 'MPPT 1')
    expect(mppt.detail).toContain('Voc 60.0V')
    expect(mppt.detail).toContain('43.2A')
    expect(mppt.detail).toContain('via Step-down 4000W')
  })

  it('unwire and remove keep the document consistent', async () => {
    const client = await connectedClient(seeded())
    const { pid, invDev } = await demoProject(client)
    const strung = await call(client, 'projects.string', {
      projectId: pid,
      destinationDeviceId: invDev,
      panelIds: undefined,
      fromCatalog: { refId: 1, count: 3 }
    })
    const removed = await call(client, 'projects.remove', { projectId: pid, deviceId: strung.data.placed[1] })
    expect(removed.data.removedWires).toHaveLength(2) // the middle panel had two legs
    const val = await call(client, 'projects.validate', { projectId: pid })
    // the remaining panels still share MPPT 1, so the topology sees one 2-panel group
    expect(val.data.strings.map((s: { panels: number }) => s.panels)).toEqual([2])
  })
})
