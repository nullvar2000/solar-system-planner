// Shared solar domain: catalog + canvas types and the pure logic that
// operates on them (terminals, topology, electricals, wire geometry, BOM,
// battery math). No React, no HTTP, no DOM — anything (client, server,
// future MCP server) can import it.
export * from './types'
export * from './battery'
export * from './bom'
export * from './electrical'
export * from './terminals'
export * from './topology'
export * from './wireGeometry'
