#!/usr/bin/env node
import { logError } from './core/logger.js'

const transport = process.env.COMPOSE_MCP_TRANSPORT ?? 'stdio'

if (transport !== 'stdio') {
  logError(`Неподдерживаемый транспорт: ${transport}`, {
    supported: ['stdio'],
  })
  process.exit(2)
}

await import('./transports/stdio.js')
