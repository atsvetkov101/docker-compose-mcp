#!/usr/bin/env node
// Ручной вызов MCP-инструмента через stdio-транспорт без IDE-клиента.
// Нужен, чтобы увидеть, как сервер логирует вызовы в stderr: stdout занят JSON-RPC,
// поэтому логи инструментов видны только в stderr.
//
// Использование (аргументы инструмента передаются JSON-строкой в COMPOSE_MCP_CALL_ARGS):
//   set "COMPOSE_MCP_ALLOWED_ROOTS=C:/gh"
//   set "COMPOSE_MCP_CALL_ARGS={"project":"demo","services":["web"]}"
//   node scripts/mcp-call.mjs compose_up
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const toolName = process.argv[2]

if (toolName === undefined || toolName === '') {
  process.stderr.write(
    'Использование: node scripts/mcp-call.mjs <tool> (аргументы в COMPOSE_MCP_CALL_ARGS)\n',
  )
  process.exit(2)
}

const rawArgs = process.env.COMPOSE_MCP_CALL_ARGS ?? '{}'
let toolArgs
try {
  toolArgs = JSON.parse(rawArgs)
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`COMPOSE_MCP_CALL_ARGS содержит невалидный JSON: ${message}\n`)
  process.exit(2)
}

const serverPath = resolve(process.cwd(), 'dist/transports/stdio.js')
const child = spawn(process.execPath, [serverPath], {
  env: {
    ...process.env,
    COMPOSE_MCP_LOG_LEVEL: process.env.COMPOSE_MCP_LOG_LEVEL ?? 'info',
  },
  stdio: ['pipe', 'pipe', 'pipe'],
})

// stderr сервера (логи tool.<name> start/success/error) печатается как есть.
child.stderr.on('data', (chunk) => {
  process.stderr.write(chunk)
})

let buffer = ''
let result
let finished = false

function send(message) {
  child.stdin.write(`${JSON.stringify(message)}\n`)
}

function finish(code) {
  if (finished) {
    return
  }
  finished = true
  child.kill()
  if (result !== undefined) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  }
  process.exit(code)
}

child.stdout.on('data', (chunk) => {
  buffer += chunk.toString()
  let index = buffer.indexOf('\n')
  while (index >= 0) {
    const line = buffer.slice(0, index).trim()
    buffer = buffer.slice(index + 1)
    if (line !== '') {
      const message = JSON.parse(line)
      if (message.id === 2) {
        result = message
        finish(0)
      }
    }
    index = buffer.indexOf('\n')
  }
})

send({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'mcp-call', version: '0.0.1' },
  },
})

setTimeout(() => {
  send({ jsonrpc: '2.0', method: 'notifications/initialized' })
}, 200)

setTimeout(() => {
  send({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: toolName, arguments: toolArgs },
  })
}, 400)

setTimeout(() => {
  process.stderr.write('Таймаут ожидания ответа tools/call\n')
  finish(1)
}, 120_000)
