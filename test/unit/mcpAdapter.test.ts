import { describe, expect, it } from 'vitest'
import { SpawnProcessRunner } from '../../src/core/runner.js'
import type { CoreConfig, CoreContext } from '../../src/core/types.js'
import { createMcpServer } from '../../src/server/mcpAdapter.js'

function createConfig(): CoreConfig {
  return {
    allowedRoots: [process.cwd()],
    projects: {},
    shortTimeoutMs: 1000,
    defaultTimeoutMs: 2000,
    longTimeoutMs: 3000,
    maxOutputBytes: 4096,
    allowExec: false,
    allowDestructive: false,
    dockerBinary: 'docker',
    composeFileNames: ['compose.yaml'],
    scanDepth: 1,
    logsDefaultTail: 200,
    logsMaxTail: 5000,
    logLevel: 'info',
    logMaxStringLength: 512,
  }
}

describe('createMcpServer', () => {
  it('создаёт сервер и регистрирует инструменты', () => {
    const ctx: CoreContext = {
      config: createConfig(),
      runner: new SpawnProcessRunner(),
    }

    const server = createMcpServer(ctx)

    expect(server).toBeDefined()
    expect(typeof server.connect).toBe('function')
  })
})
