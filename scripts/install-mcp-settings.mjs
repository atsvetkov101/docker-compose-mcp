#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const SERVER_NAME = 'docker-compose'
const serverPath = resolve(process.cwd(), 'dist/transports/stdio.js')

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function findSettingsPath() {
  if (process.env.MCP_SETTINGS_PATH) {
    return process.env.MCP_SETTINGS_PATH
  }

  const appData = process.env.APPDATA ?? ''
  const candidates = [
    join(appData, 'roo-code', 'settings', 'mcp_settings.json'),
    join(
      appData,
      'Code',
      'User',
      'globalStorage',
      'yandex-cloud.sourcecraft-code-assist',
      'settings',
      'mcp_settings.json',
    ),
    join(
      appData,
      'Code',
      'User',
      'globalStorage',
      'gigacode.gigacode-vscode',
      'settings',
      'mcp_settings.json',
    ),
  ]

  const existing = candidates.find((candidate) => existsSync(candidate))
  return existing ?? candidates[0]
}

const settingsPath = findSettingsPath()
if (!settingsPath) {
  throw new Error('Не удалось определить путь к mcp_settings.json: задайте MCP_SETTINGS_PATH')
}

let settings = {}
if (existsSync(settingsPath)) {
  const raw = readFileSync(settingsPath, 'utf8').trim()
  if (raw !== '') {
    settings = JSON.parse(raw)
  }
}

if (!isObject(settings)) {
  throw new Error(`Ожидался JSON-объект в ${settingsPath}`)
}
if (!isObject(settings.mcpServers)) {
  settings.mcpServers = {}
}

const existingEntry = isObject(settings.mcpServers[SERVER_NAME])
  ? settings.mcpServers[SERVER_NAME]
  : {}

settings.mcpServers[SERVER_NAME] = {
  ...existingEntry,
  command: 'node',
  args: [serverPath],
  env: {
    COMPOSE_MCP_ALLOWED_ROOTS: process.env.COMPOSE_MCP_ALLOWED_ROOTS ?? process.cwd(),
    COMPOSE_MCP_ALLOW_EXEC: 'false',
    COMPOSE_MCP_ALLOW_DESTRUCTIVE: 'false',
    COMPOSE_MCP_LOG_LEVEL: 'info',
  },
  disabled: false,
  alwaysAllow: [],
  disabledTools: [],
}

mkdirSync(dirname(settingsPath), { recursive: true })
writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
console.log(`Обновлён ${settingsPath}`)
