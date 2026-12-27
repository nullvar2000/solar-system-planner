import { afterAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'

afterAll(async () => {
  await app.close()
})

describe('project concurrency token', () => {
  it('rejects a PUT whose expected_updated_at is stale with 409', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'lock-test', config: { version: 2, devices: [], connections: [], loads: [], pxPerFt: 10 } }
    })
    expect(created.statusCode).toBe(200)
    const project = created.json()

    // A write with the token read at creation succeeds.
    const ok = await app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}`,
      payload: {
        name: 'lock-test',
        config: { version: 2, devices: [], connections: [], loads: [], pxPerFt: 12 },
        expected_updated_at: project.updated_at
      }
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().config_json).toContain('"pxPerFt":12')

    // Replaying a token that no longer matches is rejected. (Tokens are
    // opaque updated_at strings; a fake suffix guarantees mismatch without
    // second-resolution flakiness.)
    const stale = await app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}`,
      payload: {
        name: 'lock-test',
        config: { version: 2, devices: [], connections: [], loads: [], pxPerFt: 99 },
        expected_updated_at: project.updated_at + '-stale'
      }
    })
    expect(stale.statusCode).toBe(409)
    expect(stale.json().error).toContain('changed since it was read')

    // PUT without a token keeps the old last-write-wins behavior.
    const legacy = await app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}`,
      payload: { name: 'lock-test', config: { version: 2, devices: [], connections: [], loads: [], pxPerFt: 10 } }
    })
    expect(legacy.statusCode).toBe(200)

    await app.inject({ method: 'DELETE', url: `/api/projects/${project.id}` })
  })
})
