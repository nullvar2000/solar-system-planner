import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from './app.js'

// Deployed-mode behavior: bearer auth + embedded /mcp handshake. These need a
// real listener (the MCP transport writes to raw node res, which app.inject
// doesn't model), so we bind an ephemeral port.
const TOKEN = 'test-deploy-token'

let origin = ''
let close: (() => Promise<unknown>) | null = null

beforeAll(async () => {
  process.env.SOLAR_AUTH_TOKEN = TOKEN
  const address = await app.listen({ port: 0, host: '127.0.0.1' })
  origin = address
  close = () => app.close()
})

afterAll(async () => {
  delete process.env.SOLAR_AUTH_TOKEN
  await close?.()
})

describe('deployment guardrails', () => {
  it('healthz stays open while the API requires the bearer token', async () => {
    const health = await fetch(`${origin}/healthz`)
    expect(health.status).toBe(200)
    expect(await health.json()).toEqual({ ok: true })

    const anon = await fetch(`${origin}/api/panels`)
    expect(anon.status).toBe(401)

    const wrong = await fetch(`${origin}/api/panels`, {
      headers: { Authorization: 'Bearer nope-nope-nope' }
    })
    expect(wrong.status).toBe(401)

    const authed = await fetch(`${origin}/api/panels`, {
      headers: { Authorization: `Bearer ${TOKEN}` }
    })
    expect(authed.status).toBe(200)
    expect(Array.isArray(await authed.json())).toBe(true)
  })

  it('POST /mcp completes the MCP handshake (and 401s without the token)', async () => {
    const init = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'deploy-test', version: '0' }
      }
    }
    const anon = await fetch(`${origin}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify(init)
    })
    expect(anon.status).toBe(401)

    const ok = await fetch(`${origin}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${TOKEN}`
      },
      body: JSON.stringify(init)
    })
    expect(ok.status).toBe(200)
    const data = await ok.json()
    expect(data.result.serverInfo.name).toBe('solar')

    const get = await fetch(`${origin}/mcp`, {
      headers: { Authorization: `Bearer ${TOKEN}` }
    })
    expect(get.status).toBe(405)
  })
})
