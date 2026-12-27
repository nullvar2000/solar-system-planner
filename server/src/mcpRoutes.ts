import { FastifyInstance } from 'fastify'
import { handleMcpRequest } from '@solar/mcp/embed'

// /mcp mounted on the same Fastify app as the REST API — the single deployed
// image serves client, API and MCP from one port. Stateless: POST-only, one
// fresh McpServer+transport per request (see mcp/src/embed.ts). The embedded
// MCP talks back to this same app over loopback, picking up SOLAR_AUTH_TOKEN
// like any other API client.
export async function mcpRoutes(app: FastifyInstance) {
  const apiBase = process.env.SOLAR_MCP_API_BASE ?? `http://127.0.0.1:${process.env.PORT ?? 3001}/api`

  app.post('/mcp', async (req, reply) => {
    // Fastify parsed the JSON body; hand the raw node req/res to the SDK.
    reply.hijack()
    try {
      await handleMcpRequest(apiBase, req.raw, reply.raw, req.body)
    } catch (err) {
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(400, { 'content-type': 'application/json' })
        reply.raw.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
      }
    }
  })

  const methodNotAllowed = async (_req: unknown, reply: import('fastify').FastifyReply) => {
    reply.code(405).send({ error: 'stateless MCP endpoint accepts POST only' })
  }
  app.get('/mcp', methodNotAllowed)
  app.delete('/mcp', methodNotAllowed)
}
