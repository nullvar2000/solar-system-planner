import { FastifyInstance } from 'fastify'
import { db } from '../db.js'

export async function dcConverterRoutes(app: FastifyInstance) {
  app.get('/', async () => {
    return db.prepare('SELECT * FROM dc_converters ORDER BY max_power_w').all()
  })

  app.get('/:id', async (req) => {
    const { id } = req.params as { id: string }
    const converter = db.prepare('SELECT * FROM dc_converters WHERE id = ?').get(id)
    if (!converter) return { error: 'DC converter not found' }
    return converter
  })

  app.post('/', async (req) => {
    const body = req.body as any
    const result = db.prepare(`
      INSERT INTO dc_converters (manufacturer, model, min_input_v, max_input_v, max_input_a,
        output_min_v, output_max_v, max_output_a, max_power_w, efficiency, price)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      body.manufacturer, body.model, body.min_input_v, body.max_input_v, body.max_input_a,
      body.output_min_v, body.output_max_v, body.max_output_a, body.max_power_w,
      body.efficiency ?? 0.95, body.price ?? 0
    )
    return db.prepare('SELECT * FROM dc_converters WHERE id = ?').get(result.lastInsertRowid)
  })

  app.put('/:id', async (req) => {
    const { id } = req.params as { id: string }
    const body = req.body as any
    const result = db.prepare(`
      UPDATE dc_converters SET manufacturer=?, model=?, min_input_v=?, max_input_v=?,
      max_input_a=?, output_min_v=?, output_max_v=?, max_output_a=?, max_power_w=?,
      efficiency=?, price=? WHERE id=?
    `).run(
      body.manufacturer, body.model, body.min_input_v, body.max_input_v, body.max_input_a,
      body.output_min_v, body.output_max_v, body.max_output_a, body.max_power_w,
      body.efficiency ?? 0.95, body.price ?? 0, id
    )
    if (result.changes === 0) return { error: 'DC converter not found' }
    return db.prepare('SELECT * FROM dc_converters WHERE id = ?').get(id)
  })

  app.delete('/:id', async (req) => {
    const { id } = req.params as { id: string }
    const result = db.prepare('DELETE FROM dc_converters WHERE id = ?').run(id)
    if (result.changes === 0) return { error: 'DC converter not found' }
    return { success: true }
  })
}
