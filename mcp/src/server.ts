import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ApiClient } from './api'
import { registerCatalogTools, registerProjectDesignTools } from './tools'

// Transport-agnostic core: everything the solar MCP exposes, registered on a
// fresh McpServer bound to the given API client. Entry points: index.ts
// (stdio) and http.ts (Streamable HTTP, one instance per request).
export function createMcpServer(api: ApiClient): McpServer {
  const server = new McpServer({ name: 'solar', version: '0.1.0' })
  registerCatalogTools(server, api)
  registerProjectDesignTools(server, api)
  return server
}
