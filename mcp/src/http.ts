import http from 'node:http'
import { handleMcpRequest } from './embed'

// Standalone Streamable HTTP front (dev/standalone). The deployed single image
// instead mounts the same handler on the Fastify app (server/src/mcpRoutes.ts).
const port = Number(process.env.SOLAR_MCP_PORT ?? 3002)
const base = process.env.SOLAR_API_BASE ?? 'http://localhost:3001/api'

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

const server = http.createServer(async (req, res) => {
  const path = (req.url ?? '').split('?')[0]
  if (path === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end('{"ok":true}')
    return
  }
  if (path !== '/mcp') {
    res.writeHead(404).end()
    return
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { 'content-type': 'application/json' })
    res.end('{"error":"stateless MCP endpoint accepts POST only"}')
    return
  }
  try {
    const body = await readBody(req)
    await handleMcpRequest(base, req, res, body)
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
    }
  }
})

server.listen(port, () => {
  console.log(`solar mcp: http ready on :${port}/mcp (api: ${base})`)
})
