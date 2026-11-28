#!/usr/bin/env node
// Запуск dev CLI ядра с локальной конфигурацией по умолчанию.
// Позволяет тестировать операции без MCP-клиента: npm run core:cli -- <команда>.
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const cliEntry = join(projectRoot, 'dist', 'dev', 'coreCli.js')

if (!existsSync(cliEntry)) {
  process.stderr.write('Сборка не найдена: dist/dev/coreCli.js. Выполните npm run build.\n')
  process.exit(1)
}

// Явно заданный COMPOSE_MCP_CONFIG имеет приоритет над локальным конфигом.
if (!process.env.COMPOSE_MCP_CONFIG) {
  const localConfig = join(projectRoot, 'compose-mcp.local.json')
  if (existsSync(localConfig)) {
    process.env.COMPOSE_MCP_CONFIG = localConfig
  }
}

await import(pathToFileURL(cliEntry).href)
