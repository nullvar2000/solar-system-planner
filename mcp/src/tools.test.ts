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
    '/projects': []
  }
  private nextId = 1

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
      const row = { id: this.nextId++, ...(body as Row) }
      store.push(row)
      return FakeApi.unwrap(row as T)
    }
    const idx = store.findIndex((r) => r.id === Number(id))
    if (idx < 0) return FakeApi.unwrap({ error: 'Not found' } as T)
    if (method === 'PUT') {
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
      'projects.create'
    ])
  })

  it('adds, reads, updates and deletes a panel', async () => {
    const client = await connectedClient(new FakeApi())
    const added = await call(client, 'catalog.add', { kind: 'panel', specs: panelSpecs })
    expect(added.data.id).toBe(1)

    const list = await call(client, 'catalog.list', { kind: 'panel' })
    expect(list.data).toHaveLength(1)

    const got = await call(client, 'catalog.get', { kind: 'panel', id: 1 })
    expect(got.data.model).toBe('SPS 100')

    const upd = await call(client, 'catalog.update', {
      kind: 'panel',
      id: 1,
      specs: { ...panelSpecs, price: 95 }
    })
    expect(upd.data.price).toBe(95)

    const del = await call(client, 'catalog.delete', { kind: 'panel', id: 1 })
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
