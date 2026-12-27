// End-to-end stdio smoke: spawns the real MCP server as a child process and
// drives the full protocol against the live API. Run with: pnpm smoke
// (needs the solar API on :3001; pass SOLAR_API_BASE to point elsewhere)
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const transport = new StdioClientTransport({
  command: 'node_modules/.bin/tsx',
  args: ['src/index.ts'],
  env: Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined))
})
const client = new Client({ name: 'smoke', version: '0.0.0' })
await client.connect(transport)

const tools = await client.listTools()
console.log('tools:', tools.tools.map((t) => t.name).join(', '))

async function call(name: string, args: Record<string, unknown>) {
  const res = await client.callTool({ name, arguments: args })
  const text = (res.content as { type: string; text: string }[])[0].text
  if (res.isError) throw new Error(`${name} failed: ${text}`)
  return JSON.parse(text)
}

const panels = await call('catalog.list', { kind: 'panel' })
console.log('panels:', panels.length)

const created = await call('catalog.add', {
  kind: 'panel',
  specs: {
    manufacturer: 'SmokeTest Solar',
    model: 'ST-123',
    vmp: 18.2,
    imp: 6.7,
    voc: 21.9,
    isc: 7.1,
    pmax: 123,
    width: 40,
    height: 20,
    price: 99
  }
})
console.log('added panel id:', created.id)

const similar = await call('catalog.find_similar', {
  kind: 'panel',
  query: { manufacturer: 'SmokeTest Solar', pmax: 125 }
})
console.log('find_similar matches:', similar.count, similar.matches[0]?.reasons)

const mfrs = await call('catalog.manufacturers', {})
if (!mfrs.some((m: { name: string }) => m.name === 'SmokeTest Solar')) {
  throw new Error('new manufacturer missing from vocabulary')
}

const removed = await call('catalog.delete', { kind: 'panel', id: created.id })
console.log('deleted:', JSON.stringify(removed))

const project = await call('projects.create', { name: 'smoke-delete-me' })
const read = await call('projects.get', { id: project.id })
console.log('project config:', JSON.stringify(read.config))
await fetch(`${process.env.SOLAR_API_BASE ?? 'http://localhost:3001/api'}/projects/${project.id}`, { method: 'DELETE' })

await client.close()
console.log('SMOKE OK')
