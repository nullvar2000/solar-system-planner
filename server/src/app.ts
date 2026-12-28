import Fastify from 'fastify'
import cors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { timingSafeEqual } from 'node:crypto'
import { initSchema } from './db.js'
import { panelRoutes } from './routes/panels.js'
import { inverterRoutes } from './routes/inverters.js'
import { batteryRoutes } from './routes/batteries.js'
import { chargeControllerRoutes } from './routes/chargeControllers.js'
import { dcConverterRoutes } from './routes/dcConverters.js'
import { manufacturerRoutes } from './routes/manufacturers.js'
import { projectRoutes } from './routes/projects.js'
import { mcpRoutes } from './mcpRoutes.js'

export const app = Fastify({ logger: process.env.NODE_ENV !== 'test' })

await app.register(cors, { origin: true })

// Bearer-token guard, read per request so deployments (and tests) just set the
// env. Unset = open API, as in local dev. Set = /api/* and /mcp require
// `Authorization: Bearer <SOLAR_AUTH_TOKEN>`; /healthz and the static client
// bundle stay open (homelab tradeoff: the token rides inside the bundle via
// VITE_API_TOKEN).
app.addHook('onRequest', async (req, reply) => {
  const token = process.env.SOLAR_AUTH_TOKEN
  if (!token) return
  const path = req.url.split('?')[0]
  if (path.startsWith('/api') || path === '/mcp') {
    const header = req.headers.authorization ?? ''
    const presented = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '')
    const expected = Buffer.from(token)
    if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
      await reply.code(401).send({ error: 'Missing or invalid bearer token' })
    }
  }
})

initSchema()

app.register(panelRoutes, { prefix: '/api/panels' })
app.register(inverterRoutes, { prefix: '/api/inverters' })
app.register(batteryRoutes, { prefix: '/api/batteries' })
app.register(chargeControllerRoutes, { prefix: '/api/charge-controllers' })
app.register(dcConverterRoutes, { prefix: '/api/dc-converters' })
app.register(manufacturerRoutes, { prefix: '/api/manufacturers' })
app.register(projectRoutes, { prefix: '/api/projects' })
await app.register(mcpRoutes)

// Container/K8s liveness+readiness probe.
app.get('/healthz', async () => ({ ok: true }))
app.get('/api/health', async () => ({ status: 'ok' }))

// Single-image serving: once `pnpm build` has produced client/dist, the same
// process serves the SPA (dev keeps using vite on :5173).
const clientDist = resolve(dirname(fileURLToPath(import.meta.url)), '../../client/dist')
if (existsSync(join(clientDist, 'index.html'))) {
  await app.register(fastifyStatic, {
    root: clientDist,
    prefix: '/',
    index: ['index.html'],
    wildcard: false
  })
  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0]
    if (path.startsWith('/api') || path === '/mcp') return reply.code(404).send({ error: 'Not Found' })
    if (req.method === 'GET' || req.method === 'HEAD') return reply.sendFile('index.html')
    return reply.code(404).send({ error: 'Not Found' })
  })
}
