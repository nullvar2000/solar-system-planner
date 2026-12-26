import { afterAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'

const controllerBody = {
  manufacturer: 'VoltGuard',
  model: 'VG-60',
  type: 'mppt',
  max_pv_v: 150,
  max_charge_a: 60,
  price: 250
}

let createdId: number

afterAll(async () => {
  await app.close()
})

describe('charge controllers API', () => {
  it('creates a charge controller with type and battery_v defaults', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/charge-controllers',
      payload: { ...controllerBody, type: undefined }
    })
    expect(res.statusCode).toBe(200)
    const controller = res.json()
    expect(controller.id).toBeTypeOf('number')
    expect(controller.type).toBe('mppt')
    expect(controller.battery_v).toBe(0)
    createdId = controller.id
  })

  it('creates a pwm controller with a fixed battery voltage', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/charge-controllers',
      payload: { ...controllerBody, model: 'VG-30P', type: 'pwm', battery_v: 24 }
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().type).toBe('pwm')
    expect(res.json().battery_v).toBe(24)

    const del = await app.inject({ method: 'DELETE', url: `/api/charge-controllers/${res.json().id}` })
    expect(del.json()).toEqual({ success: true })
  })

  it('updates the controller', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/charge-controllers/${createdId}`,
      payload: { ...controllerBody, max_charge_a: 80 }
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().max_charge_a).toBe(80)
  })

  it('reads the controller back from the list', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/charge-controllers' })
    expect(res.statusCode).toBe(200)
    const found = res.json().find((c: { id: number }) => c.id === createdId)
    expect(found.max_charge_a).toBe(80)
  })

  it('deletes a charge controller', async () => {
    const res = await app.inject({ method: 'DELETE', url: `/api/charge-controllers/${createdId}` })
    expect(res.json()).toEqual({ success: true })

    const gone = await app.inject({ method: 'GET', url: `/api/charge-controllers/${createdId}` })
    expect(gone.json()).toEqual({ error: 'Charge controller not found' })
  })
})
