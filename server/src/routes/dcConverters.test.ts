import { afterAll, describe, expect, it } from 'vitest'
import { app } from '../app.js'

const converterBody = {
  manufacturer: 'BuckCo',
  model: 'BK-3600',
  min_input_v: 20,
  max_input_v: 150,
  max_input_a: 15,
  output_min_v: 40,
  output_max_v: 60,
  max_output_a: 50,
  max_power_w: 3000
}

let createdId: number

afterAll(async () => {
  await app.close()
})

describe('dc converters API', () => {
  it('creates a converter with efficiency and price defaults', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/dc-converters', payload: converterBody })
    expect(res.statusCode).toBe(200)
    const converter = res.json()
    expect(converter.id).toBeTypeOf('number')
    expect(converter.efficiency).toBe(0.95)
    expect(converter.price).toBe(0)
    createdId = converter.id
  })

  it('creates a converter with explicit efficiency and price', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/dc-converters',
      payload: { ...converterBody, model: 'BK-4800', efficiency: 0.97, price: 300 }
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().efficiency).toBe(0.97)
    expect(res.json().price).toBe(300)

    const del = await app.inject({ method: 'DELETE', url: `/api/dc-converters/${res.json().id}` })
    expect(del.json()).toEqual({ success: true })
  })

  it('updates the converter', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/dc-converters/${createdId}`,
      payload: { ...converterBody, max_output_a: 60 }
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().max_output_a).toBe(60)
  })

  it('reads the converter back from the list', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/dc-converters' })
    expect(res.statusCode).toBe(200)
    const found = res.json().find((c: { id: number }) => c.id === createdId)
    expect(found.max_output_a).toBe(60)
  })

  it('deletes a dc converter', async () => {
    const res = await app.inject({ method: 'DELETE', url: `/api/dc-converters/${createdId}` })
    expect(res.json()).toEqual({ success: true })

    const gone = await app.inject({ method: 'GET', url: `/api/dc-converters/${createdId}` })
    expect(gone.json()).toEqual({ error: 'DC converter not found' })
  })
})
