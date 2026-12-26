import { FastifyInstance } from 'fastify'
import { db } from '../db.js'

export async function chargeControllerRoutes(app: FastifyInstance) {
  app.get('/', async () => {
    return db.prepare('SELECT * FROM charge_controllers ORDER BY max_charge_a').all()
  })

  app.get('/:id', async (req) => {
    const { id } = req.params as { id: string }
    const controller = db.prepare('SELECT * FROM charge_controllers WHERE id = ?').get(id)
    if (!controller) return { error: 'Charge controller not found' }
    return controller
  })

  app.post('/', async (req) => {
    const body = req.body as any
    const result = db.prepare(`
      INSERT INTO charge_controllers (manufacturer, model, type, max_pv_v, max_charge_a, battery_v, price)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      body.manufacturer, body.model, body.type ?? 'mppt',
      body.max_pv_v, body.max_charge_a, body.battery_v ?? 0, body.price ?? 0
    )
    return db.prepare('SELECT * FROM charge_controllers WHERE id = ?').get(result.lastInsertRowid)
  })

  app.put('/:id', async (req) => {
    const { id } = req.params as { id: string }
    const body = req.body as any
    const result = db.prepare(`
      UPDATE charge_controllers SET manufacturer=?, model=?, type=?, max_pv_v=?,
      max_charge_a=?, battery_v=?, price=? WHERE id=?
    `).run(
      body.manufacturer, body.model, body.type ?? 'mppt',
      body.max_pv_v, body.max_charge_a, body.battery_v ?? 0, body.price ?? 0, id
    )
    if (result.changes === 0) return { error: 'Charge controller not found' }
    return db.prepare('SELECT * FROM charge_controllers WHERE id = ?').get(id)
  })

  app.delete('/:id', async (req) => {
    const { id } = req.params as { id: string }
    const result = db.prepare('DELETE FROM charge_controllers WHERE id = ?').run(id)
    if (result.changes === 0) return { error: 'Charge controller not found' }
    return { success: true }
  })
}
