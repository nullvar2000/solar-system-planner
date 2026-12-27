import type http from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { httpApiClient } from './api'
import { createMcpServer } from './server'

// Stateless Streamable HTTP handler for one POST request: a fresh McpServer +
// transport each time. All solar tools are request->response, so no sessions
// are needed and this scales horizontally. Two hosts use it: mcp/src/http.ts
// (standalone :3002, reads its own body) and the server's /mcp route (the
// single deployed image, where Fastify parses the body and hands us the raw
// req/res).
export async function handleMcpRequest(
  apiBase: string,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  body: unknown
): Promise<void> {
  const mcp = createMcpServer(httpApiClient(apiBase))
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true
  })
  res.on('close', () => {
    void transport.close()
    void mcp.close()
  })
  await mcp.connect(transport)
  await transport.handleRequest(req, res, body)
}
