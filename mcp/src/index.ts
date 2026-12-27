import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { httpApiClient } from './api'
import { createMcpServer } from './server'

const base = process.env.SOLAR_API_BASE ?? 'http://localhost:3001/api'

const server = createMcpServer(httpApiClient(base))
await server.connect(new StdioServerTransport())
// stdout is the protocol channel — logs must go to stderr
console.error(`solar mcp: stdio ready (api: ${base})`)
