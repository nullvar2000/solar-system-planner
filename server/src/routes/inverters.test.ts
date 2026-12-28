import { afterAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'

const inverterBody = {
  manufacturer: 'PowMax',
  model: 'PM-1500',
  mppt_min_v: 20,
  mppt_max_v: 100,
  max_input_a: 25,
  max_power_w: 1500,
  max_pv_inputs: 2,
  price: 600
}

let createdId: number

afterAll(async () => {
  await app.close()
})

describe('inverters API', () => {
  it('creates an inverter with battery_voltage defaulting to 0', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/inverters', payload: inverterBody })
    expect(res.statusCode).toBe(200)
    const inverter = res.json()
    expect(inverter.id).toBeTypeOf('number')
    expect(inverter.battery_voltage).toBe(0)
    createdId = inverter.id
  })

  it('creates an inverter with a battery voltage', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/inverters',
      payload: { ...inverterBody, model: 'PM-5kH', battery_voltage: 48 }
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().battery_voltage).toBe(48)

    const del = await app.inject({ method: 'DELETE', url: `/api/inverters/${res.json().id}` })
    expect(del.json()).toEqual({ success: true })
  })

  it('creates a battery-only inverter with 0 PV inputs', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/inverters',
      payload: { ...inverterBody, model: 'PM-2kAC', max_pv_inputs: 0, battery_voltage: 24 }
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().max_pv_inputs).toBe(0)

    const del = await app.inject({ method: 'DELETE', url: `/api/inverters/${res.json().id}` })
    expect(del.json()).toEqual({ success: true })
  })

  it('updates the battery voltage', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/inverters/${createdId}`,
      payload: { ...inverterBody, battery_voltage: 24 }
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().battery_voltage).toBe(24)
  })

  it('reads the battery voltage back from the list', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/inverters' })
    expect(res.statusCode).toBe(200)
    const found = res.json().find((i: { id: number }) => i.id === createdId)
    expect(found.battery_voltage).toBe(24)
  })

  it('round-trips per-input mppt_inputs overrides', async () => {
    const mpptInputs = [
      { name: 'MC4', min_v: 60, max_v: 280, max_a: 16, max_w: 2000 },
      { name: 'XT60', min_v: 12, max_v: 60, max_a: 25, max_w: 1000 }
    ]
    const res = await app.inject({
      method: 'POST',
      url: '/api/inverters',
      payload: { ...inverterBody, model: 'PM-dual', mppt_inputs: mpptInputs }
    })
    expect(res.statusCode).toBe(200)
    const created = res.json()
    expect(created.mppt_inputs).toEqual(mpptInputs)

    const listed = await app.inject({ method: 'GET', url: '/api/inverters' })
    const found = listed.json().find((i: { id: number }) => i.id === created.id)
    expect(found.mppt_inputs).toEqual(mpptInputs)

    const cleared = await app.inject({
      method: 'PUT',
      url: `/api/inverters/${created.id}`,
      payload: { ...inverterBody, model: 'PM-dual', mppt_inputs: null }
    })
    expect(cleared.json().mppt_inputs).toBeNull()

    await app.inject({ method: 'DELETE', url: `/api/inverters/${created.id}` })
  })

  it('deletes an inverter', async () => {
    const res = await app.inject({ method: 'DELETE', url: `/api/inverters/${createdId}` })
    expect(res.json()).toEqual({ success: true })

    const gone = await app.inject({ method: 'GET', url: `/api/inverters/${createdId}` })
    expect(gone.json()).toEqual({ error: 'Inverter not found' })
  })
})
