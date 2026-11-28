import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CommandFailedError } from '../../src/core/errors.js'
import { buildPsArgs, parsePsOutput, ps, psForProject } from '../../src/core/operations/ps.js'
import type {
  CommandInput,
  CommandResult,
  CoreConfig,
  CoreContext,
  ProcessRunner,
} from '../../src/core/types.js'

class FakeRunner implements ProcessRunner {
  readonly calls: CommandInput[] = []
  private readonly result: Partial<CommandResult>

  constructor(result: Partial<CommandResult> = {}) {
    this.result = result
  }

  async run(input: CommandInput): Promise<CommandResult> {
    this.calls.push(input)
    return {
      exitCode: 0,
      stdout: '',
      stderr: '',
      durationMs: 1,
      truncated: false,
      timedOut: false,
      ...this.result,
    }
  }
}

let base: string
let allowed: string
let projectDir: string
let outsideDir: string

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'compose-mcp-ps-'))
  allowed = join(base, 'allowed')
  projectDir = join(allowed, 'demo')
  outsideDir = join(base, 'outside')
  mkdirSync(projectDir, { recursive: true })
  mkdirSync(outsideDir, { recursive: true })
  writeFileSync(join(projectDir, 'compose.yaml'), 'services: {}\n')
  writeFileSync(join(outsideDir, 'compose.yaml'), 'services: {}\n')
})

afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

function createConfig(overrides: Partial<CoreConfig> = {}): CoreConfig {
  return {
    allowedRoots: [allowed],
    projects: { demo: projectDir },
    shortTimeoutMs: 1000,
    defaultTimeoutMs: 1000,
    longTimeoutMs: 5000,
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
    ...overrides,
  }
}

function createContext(runner: ProcessRunner, config: CoreConfig = createConfig()): CoreContext {
  return { config, runner }
}

describe('buildPsArgs', () => {
  it('собирает базовые аргументы', () => {
    expect(buildPsArgs({})).toEqual(['compose', 'ps', '--format', 'json'])
  })

  it('добавляет --all только при true', () => {
    expect(buildPsArgs({ all: true })).toEqual(['compose', 'ps', '--format', 'json', '--all'])
    expect(buildPsArgs({ all: false })).toEqual(['compose', 'ps', '--format', 'json'])
  })
})

describe('parsePsOutput', () => {
  it('разбирает JSON-массив', () => {
    const entries = parsePsOutput('[{"Service":"web","State":"running"}]')
    expect(entries).toEqual([{ Service: 'web', State: 'running' }])
  })

  it('разбирает построчный JSON', () => {
    const entries = parsePsOutput(
      '{"Service":"web","State":"running"}\r\n{"Service":"db","State":"exited"}\n',
    )
    expect(entries).toEqual([
      { Service: 'web', State: 'running' },
      { Service: 'db', State: 'exited' },
    ])
  })

  it('возвращает пустой массив для пустого вывода', () => {
    expect(parsePsOutput('  \n')).toEqual([])
  })

  it('отклоняет JSON-скаляр в строке', () => {
    expect(() => parsePsOutput('42')).toThrow(CommandFailedError)
  })

  it('отклоняет некорректный JSON', () => {
    expect(() => parsePsOutput('{oops}')).toThrow()
  })
})

describe('ps', () => {
  it('возвращает контейнеры и передаёт корректные аргументы', async () => {
    const runner = new FakeRunner({
      stdout: '[{"Service":"web","State":"running"}]',
    })

    const result = await ps({ project: 'demo', all: true }, createContext(runner))

    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('ожидался успешный результат')
    }
    expect(result.data).toEqual({
      project: 'demo',
      entries: [{ Service: 'web', State: 'running' }],
      truncated: false,
    })

    expect(runner.calls).toHaveLength(1)
    const call = runner.calls[0]
    expect(call?.command).toBe('docker')
    expect(call?.args).toEqual(['compose', 'ps', '--format', 'json', '--all'])
    expect(call?.cwd).toBe(projectDir)
    expect(call?.timeoutMs).toBe(1000)
    expect(call?.maxOutputBytes).toBe(4096)
    expect(result.meta.command).toEqual(['docker', 'compose', 'ps', '--format', 'json', '--all'])
  })

  it('возвращает COMMAND_FAILED при ненулевом коде', async () => {
    const runner = new FakeRunner({ exitCode: 2, stderr: 'daemon is not running' })

    const result = await ps({ project: 'demo' }, createContext(runner))

    expect(result.ok).toBe(false)
    if (result.ok) {
      throw new Error('ожидался отказ')
    }
    expect(result.error.code).toBe('COMMAND_FAILED')
    expect(result.error.details).toMatchObject({
      exitCode: 2,
      stderr: 'daemon is not running',
    })
  })

  it('возвращает COMMAND_TIMEOUT при таймауте', async () => {
    const runner = new FakeRunner({ timedOut: true })

    const result = await ps({ project: 'demo' }, createContext(runner))

    expect(result.ok).toBe(false)
    if (result.ok) {
      throw new Error('ожидался отказ')
    }
    expect(result.error.code).toBe('COMMAND_TIMEOUT')
  })

  it('пробрасывает признак усечения вывода', async () => {
    const runner = new FakeRunner({ stdout: '[]', truncated: true })

    const result = await ps({ project: 'demo' }, createContext(runner))

    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('ожидался успешный результат')
    }
    expect(result.data.truncated).toBe(true)
  })

  it('отклоняет проект, объявленный вне allowedRoots', async () => {
    const runner = new FakeRunner()
    const config = createConfig({ projects: { demo: outsideDir } })

    const result = await ps({ project: 'demo' }, createContext(runner, config))

    expect(result.ok).toBe(false)
    if (result.ok) {
      throw new Error('ожидался отказ')
    }
    expect(result.error.code).toBe('PATH_NOT_ALLOWED')
    expect(runner.calls).toHaveLength(0)
  })

  it('отклоняет недопустимое имя проекта', async () => {
    const result = await ps({ project: 'bad name' }, createContext(new FakeRunner()))

    expect(result.ok).toBe(false)
    if (result.ok) {
      throw new Error('ожидался отказ')
    }
    expect(result.error.code).toBe('GUARD_VIOLATION')
  })

  it('возвращает PROJECT_NOT_FOUND для неизвестного проекта', async () => {
    const config = createConfig({ projects: {}, scanDepth: 0 })

    const result = await ps({ project: 'demo' }, createContext(new FakeRunner(), config))

    expect(result.ok).toBe(false)
    if (result.ok) {
      throw new Error('ожидался отказ')
    }
    expect(result.error.code).toBe('PROJECT_NOT_FOUND')
  })
})

describe('psForProject', () => {
  it('работает с уже разрешённым проектом', async () => {
    const runner = new FakeRunner({ stdout: '{"Service":"sleeper"}' })
    const project = {
      name: 'manual',
      directory: projectDir,
      composeFile: join(projectDir, 'compose.yaml'),
    }

    const result = await psForProject(project, {}, createContext(runner))

    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('ожидался успешный результат')
    }
    expect(result.data.project).toBe('manual')
    expect(result.data.entries).toEqual([{ Service: 'sleeper' }])
    expect(runner.calls[0]?.cwd).toBe(projectDir)
  })
})
