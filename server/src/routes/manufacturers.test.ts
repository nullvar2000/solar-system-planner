import { afterAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'

let panelId: number
let inverterId: number

afterAll(async () => {
  await app.close()
})

describe('manufacturers vocabulary API', () => {
  it('collects distinct manufacturer names across all catalog tables', async () => {
    const panel = await app.inject({
      method: 'POST',
      url: '/api/panels',
      payload: {
        manufacturer: 'ZenithSolar',
        model: 'Z-100',
        vmp: 18,
        imp: 5,
        voc: 22,
        isc: 5.5,
        pmax: 100,
        width: 40,
        height: 20
      }
    })
    expect(panel.statusCode).toBe(200)
    panelId = panel.json().id

    const inverter = await app.inject({
      method: 'POST',
      url: '/api/inverters',
      payload: {
        manufacturer: 'AmpVault',
        model: 'AV-1000',
        mppt_min_v: 20,
        mppt_max_v: 100,
        max_input_a: 20,
        max_power_w: 1000
      }
    })
    expect(inverter.statusCode).toBe(200)
    inverterId = inverter.json().id

    // second product with an existing manufacturer must not duplicate it
    const battery = await app.inject({
      method: 'POST',
      url: '/api/batteries',
      payload: {
        manufacturer: 'ZenithSolar',
        model: 'Z-B50',
        chemistry: 'AGM',
        nominal_v: 12,
        capacity_ah: 50
      }
    })
    expect(battery.statusCode).toBe(200)
    const batteryId = battery.json().id

    const res = await app.inject({ method: 'GET', url: '/api/manufacturers' })
    expect(res.statusCode).toBe(200)
    const names = res.json().map((m: { name: string }) => m.name)
    expect(names).toContain('ZenithSolar')
    expect(names).toContain('AmpVault')
    expect(names.filter((n: string) => n === 'ZenithSolar')).toHaveLength(1)
    // sorted alphabetically
    expect(names).toEqual([...names].sort())

    await app.inject({ method: 'DELETE', url: `/api/panels/${panelId}` })
    await app.inject({ method: 'DELETE', url: `/api/inverters/${inverterId}` })
    await app.inject({ method: 'DELETE', url: `/api/batteries/${batteryId}` })
  })

  it('drops names that no product uses', async () => {
    const panel = await app.inject({
      method: 'POST',
      url: '/api/panels',
      payload: {
        manufacturer: 'GhostBrand',
        model: 'G-1',
        vmp: 18,
        imp: 5,
        voc: 22,
        isc: 5.5,
        pmax: 100,
        width: 40,
        height: 20
      }
    })
    const id = panel.json().id

    const before = await app.inject({ method: 'GET', url: '/api/manufacturers' })
    expect(before.json().map((m: { name: string }) => m.name)).toContain('GhostBrand')

    await app.inject({ method: 'DELETE', url: `/api/panels/${id}` })

    const after = await app.inject({ method: 'GET', url: '/api/manufacturers' })
    expect(after.json().map((m: { name: string }) => m.name)).not.toContain('GhostBrand')
  })
})
