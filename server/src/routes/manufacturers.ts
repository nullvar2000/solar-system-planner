import { FastifyInstance } from 'fastify'
import { db } from '../db.js'

// Tier 1 manufacturer vocabulary: the distinct manufacturer names currently in
// use across the catalog tables. Derived (no own table) so it auto-seeds,
// grows as products are added, and self-cleans when a name stops being used.
export async function manufacturerRoutes(app: FastifyInstance) {
  app.get('/', async () => {
    const rows = db
      .prepare(
        `SELECT DISTINCT manufacturer FROM (
           SELECT manufacturer FROM panels
           UNION ALL SELECT manufacturer FROM inverters
           UNION ALL SELECT manufacturer FROM batteries
           UNION ALL SELECT manufacturer FROM charge_controllers
           UNION ALL SELECT manufacturer FROM dc_converters
         )
         ORDER BY manufacturer`
      )
      .all() as { manufacturer: string }[]
    return rows.map((r) => ({ name: r.manufacturer }))
  })
}
