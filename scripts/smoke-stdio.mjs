#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const serverPath = resolve(process.cwd(), 'dist/transports/stdio.js')
const child = spawn(process.execPath, [serverPath], {
  env: {
    ...process.env,
    COMPOSE_MCP_ALLOWED_ROOTS: process.cwd(),
    COMPOSE_MCP_PROJECTS: JSON.stringify({ fixture: 'test/fixtures/compose' }),
  },
  stdio: ['pipe', 'pipe', 'pipe'],
})

const messages = []
let buffer = ''

child.stdout.on('data', (chunk) => {
  buffer += chunk.toString()
  let index = buffer.indexOf('\n')
  while (index >= 0) {
    const line = buffer.slice(0, index).trim()
    buffer = buffer.slice(index + 1)
    if (line !== '') {
      messages.push(JSON.parse(line))
    }
    index = buffer.indexOf('\n')
  }
})

child.stderr.on('data', (chunk) => {
  process.stderr.write(chunk)
})

function send(message) {
  child.stdin.write(`${JSON.stringify(message)}\n`)
}

send({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'smoke-stdio', version: '0.0.1' },
  },
})

setTimeout(() => {
  send({ jsonrpc: '2.0', method: 'notifications/initialized' })
}, 200)

setTimeout(() => {
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
}, 400)

setTimeout(() => {
  send({ jsonrpc: '2.0', id: 3, method: 'resources/list', params: {} })
}, 600)

setTimeout(() => {
  send({
    jsonrpc: '2.0',
    id: 4,
    method: 'resources/read',
    params: { uri: 'compose://fixture/file' },
  })
}, 800)

setTimeout(() => {
  const init = messages.find((message) => message.id === 1)
  const tools = messages.find((message) => message.id === 2)
  const resources = messages.find((message) => message.id === 3)
  const fileResource = messages.find((message) => message.id === 4)

  if (init === undefined || tools === undefined || fileResource === undefined) {
    process.stderr.write(`Нет ответа от сервера: ${JSON.stringify(messages)}\n`)
    child.kill()
    process.exit(1)
  }

  const fileText = fileResource.result?.contents?.[0]?.text ?? ''

  console.log(
    JSON.stringify(
      {
        server: init.result?.serverInfo,
        tools: tools.result?.tools?.map((tool) => tool.name),
        resources: resources?.result?.resources?.map((item) => item.uri),
        fileResource: {
          uri: fileResource.result?.contents?.[0]?.uri,
          mimeType: fileResource.result?.contents?.[0]?.mimeType,
          hasServices: fileText.includes('services:'),
        },
      },
      null,
      2,
    ),
  )
  child.kill()
  process.exit(0)
}, 1800)
