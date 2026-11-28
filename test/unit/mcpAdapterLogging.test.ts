import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configureLogger } from '../../src/core/logger.js'
import type {
  CommandResult,
  CoreConfig,
  CoreContext,
  ProcessRunner,
} from '../../src/core/types.js'
import { executeToolCall } from '../../src/server/mcpAdapter.js'
import { toolDefinitions } from '../../src/server/toolRegistry.js'
import type { AnyToolDefinition } from '../../src/server/toolRegistry.js'

class FakeRunner implements ProcessRunner {
  async run(): Promise<CommandResult> {
    return {
      exitCode: 0,
      stdout: '',
      stderr: '',
      durationMs: 1,
      truncated: false,
      timedOut: false,
    }
  }
}

let base: string
let allowed: string
let projectDir: string
let captured = ''

function createConfig(): CoreConfig {
  return {
    allowedRoots: [allowed],
    projects: { demo: projectDir },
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

function createContext(): CoreContext {
  return { config: createConfig(), runner: new FakeRunner() }
}

function findTool(name: string): AnyToolDefinition {
  const tool = toolDefinitions.find((item) => item.name === name)
  if (tool === undefined) {
    throw new Error(`Инструмент не найден: ${name}`)
  }
  return tool
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'compose-mcp-log-'))
  allowed = join(base, 'allowed')
  projectDir = join(allowed, 'demo')
  mkdirSync(projectDir, { recursive: true })
  writeFileSync(join(projectDir, 'compose.yaml'), 'services:\n  web:\n    image: alpine:3.20\n')

  captured = ''
  configureLogger('info')
  vi.spyOn(process.stderr, 'write').mockImplementation(((
    chunk: string | Uint8Array,
  ): boolean => {
    captured += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8')
    return true
  }) as typeof process.stderr.write)
})

afterEach(() => {
  vi.restoreAllMocks()
  configureLogger('info')
  rmSync(base, { recursive: true, force: true })
})

describe('executeToolCall: логирование', () => {
  it('логирует start и success успешного инструмента', async () => {
    const result = await executeToolCall(findTool('compose_list_projects'), {}, createContext())

    expect(result.isError).toBe(false)
    expect(captured).toContain('[info] tool.compose_list_projects start')
    expect(captured).toContain('[info] tool.compose_list_projects success')
    expect(captured).toContain('"durationMs":')
  })

  it('логирует start и error при отказе гейта', async () => {
    const result = await executeToolCall(
      findTool('compose_exec'),
      { project: 'demo', service: 'web', command: ['echo', 'secret-token'] },
      createContext(),
    )

    expect(result.isError).toBe(true)
    expect(captured).toContain('[info] tool.compose_exec start')
    expect(captured).toContain('"command":"[2 args]"')
    expect(captured).not.toContain('secret-token')
    expect(captured).toContain('[error] tool.compose_exec error')
    expect(captured).toContain('"code":"EXEC_DISABLED"')
  })

  it('логирует INVALID_ARGUMENT для невалидных аргументов', async () => {
    const result = await executeToolCall(findTool('compose_ps'), {}, createContext())

    expect(result.isError).toBe(true)
    expect(captured).toContain('[error] tool.compose_ps error')
    expect(captured).toContain('"code":"INVALID_ARGUMENT"')
    expect(captured).not.toContain('tool.compose_ps start')
  })

  it('логирует имя каждого зарегистрированного инструмента', async () => {
    const ctx = createContext()
    for (const tool of toolDefinitions) {
      captured = ''
      await executeToolCall(tool, {}, ctx)
      expect(captured).toContain(`tool.${tool.name}`)
    }
  })

  it('не пишет в stdout', async () => {
    const stdoutSpy = vi.spyOn(process.stdout, 'write')
    await executeToolCall(findTool('compose_list_projects'), {}, createContext())

    expect(stdoutSpy).not.toHaveBeenCalled()
  })
})
