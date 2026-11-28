#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { loadConfig } from '../core/config.js'
import { configureLogger, logError, logInfo } from '../core/logger.js'
import { SpawnProcessRunner } from '../core/runner.js'
import type { CoreContext } from '../core/types.js'
import { createMcpServer } from '../server/mcpAdapter.js'

async function main(): Promise<void> {
  const config = loadConfig()
  configureLogger(config.logLevel)
  const ctx: CoreContext = {
    config,
    runner: new SpawnProcessRunner(),
  }

  const server = createMcpServer(ctx)
  const transport = new StdioServerTransport()
  await server.connect(transport)

  logInfo('docker-compose-mcp запущен на stdio', {
    allowedRoots: config.allowedRoots,
    allowExec: config.allowExec,
    allowDestructive: config.allowDestructive,
  })
}

main().catch((error: unknown) => {
  logError('Не удалось запустить MCP-сервер', {
    message: error instanceof Error ? error.message : String(error),
  })
  process.exitCode = 1
})
