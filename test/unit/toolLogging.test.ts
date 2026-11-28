import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configureLogger } from '../../src/core/logger.js'
import type { CoreConfig } from '../../src/core/types.js'
import {
  logToolFailure,
  logToolInvalidArguments,
  logToolStart,
  logToolSuccess,
  sanitizeToolArgs,
} from '../../src/server/toolLogging.js'

let captured = ''

function createConfig(overrides: Partial<CoreConfig> = {}): CoreConfig {
  return {
    allowedRoots: [process.cwd()],
    projects: {},
    shortTimeoutMs: 1000,
    defaultTimeoutMs: 2000,
    longTimeoutMs: 3000,
    maxOutputBytes: 4096,
    allowExec: true,
    allowDestructive: false,
    dockerBinary: 'docker',
    composeFileNames: ['compose.yaml'],
    scanDepth: 1,
    logsDefaultTail: 200,
    logsMaxTail: 5000,
    logLevel: 'info',
    logMaxStringLength: 32,
    ...overrides,
  }
}

beforeEach(() => {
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
})

describe('sanitizeToolArgs', () => {
  it('маскирует секретные ключи на любой глубине', () => {
    const sanitized = sanitizeToolArgs(
      'compose_demo',
      {
        project: 'demo',
        password: 'p@ss',
        nested: { apiKey: 'key', token: 'tok', value: 'ok' },
      },
      createConfig(),
    )

    expect(sanitized).toEqual({
      project: 'demo',
      password: '***',
      nested: { apiKey: '***', token: '***', value: 'ok' },
    })
  })

  it('усекает длинные строки по лимиту конфига', () => {
    const sanitized = sanitizeToolArgs(
      'compose_demo',
      { text: 'x'.repeat(40) },
      createConfig(),
    )

    expect(sanitized.text).toBe(`${'x'.repeat(32)}…[truncated]`)
  })

  it('скрывает команду exec на уровне info', () => {
    configureLogger('info')
    const sanitized = sanitizeToolArgs(
      'compose_exec',
      {
        project: 'demo',
        service: 'db',
        command: ['psql', 'postgres://user:secret@db/app'],
      },
      createConfig(),
    )

    expect(sanitized.command).toBe('[2 args]')
    expect(JSON.stringify(sanitized)).not.toContain('secret')
  })

  it('раскрывает команду exec на уровне debug', () => {
    configureLogger('debug')
    const sanitized = sanitizeToolArgs(
      'compose_exec',
      {
        project: 'demo',
        service: 'db',
        command: ['psql', 'postgres://user:secret@db/app'],
      },
      createConfig(),
    )

    expect(sanitized.command).toEqual(['psql', 'postgres://user:secret@db/app'])
  })
})

describe('события логирования инструментов', () => {
  it('пишет start с аргументами', () => {
    logToolStart('compose_ps', { project: 'demo' }, createConfig())

    expect(captured).toContain('[info] tool.compose_ps start')
    expect(captured).toContain('"project":"demo"')
  })

  it('пишет success с длительностью', () => {
    logToolSuccess('compose_ps', 42, createConfig())

    expect(captured).toContain('[info] tool.compose_ps success')
    expect(captured).toContain('"durationMs":42')
  })

  it('пишет command только на уровне debug', () => {
    configureLogger('info')
    logToolSuccess('compose_up', 1, createConfig(), ['docker', 'compose', 'up'])
    expect(captured).not.toContain('tool.compose_up command')

    configureLogger('debug')
    logToolSuccess('compose_up', 1, createConfig(), ['docker', 'compose', 'up'])
    expect(captured).toContain('tool.compose_up command')
  })

  it('пишет error для сериализованной ошибки', () => {
    logToolFailure(
      'compose_exec',
      5,
      { code: 'EXEC_DISABLED', message: 'exec запрещён: включите allowExec' },
      createConfig(),
    )

    expect(captured).toContain('[error] tool.compose_exec error')
    expect(captured).toContain('"code":"EXEC_DISABLED"')
  })

  it('пишет error для исключения', () => {
    logToolFailure('compose_ps', 1, new Error('boom'), createConfig())

    expect(captured).toContain('"code":"COMMAND_FAILED"')
    expect(captured).toContain('"message":"boom"')
  })

  it('не выводит stderr команды в деталях ошибки', () => {
    logToolFailure(
      'compose_ps',
      1,
      {
        code: 'COMMAND_FAILED',
        message: 'docker compose завершился с кодом 1',
        details: { exitCode: 1, stderr: 'password=secret' },
      },
      createConfig(),
    )

    expect(captured).toContain('"exitCode":1')
    expect(captured).not.toContain('password=secret')
  })

  it('пишет INVALID_ARGUMENT со списком полей', () => {
    logToolInvalidArguments('compose_ps', [{ path: ['project'] }], 1)

    expect(captured).toContain('[error] tool.compose_ps error')
    expect(captured).toContain('"code":"INVALID_ARGUMENT"')
    expect(captured).toContain('"fields":["project"]')
  })

  it('уважает уровень off', () => {
    configureLogger('off')
    logToolStart('compose_ps', { project: 'demo' }, createConfig())

    expect(captured).toBe('')
  })

  it('уровень error скрывает info, но пропускает error', () => {
    configureLogger('error')
    logToolStart('compose_ps', { project: 'demo' }, createConfig())
    expect(captured).toBe('')

    logToolFailure('compose_ps', 1, new Error('boom'), createConfig())
    expect(captured).toContain('[error] tool.compose_ps error')
  })
})
