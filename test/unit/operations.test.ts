import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildBuildArgs, buildForProject } from '../../src/core/operations/build.js'
import { buildConfigArgs, configForProject } from '../../src/core/operations/config.js'
import { buildDownArgs, downForProject } from '../../src/core/operations/down.js'
import { buildExecArgs, execForProject } from '../../src/core/operations/exec.js'
import { listProjects } from '../../src/core/operations/listProjects.js'
import { buildLogsArgs, logsForProject } from '../../src/core/operations/logs.js'
import { buildPullArgs, pullForProject } from '../../src/core/operations/pull.js'
import { buildRestartArgs, restartForProject } from '../../src/core/operations/restart.js'
import { buildStopArgs, stopForProject } from '../../src/core/operations/stop.js'
import { buildUpArgs, upForProject } from '../../src/core/operations/up.js'
import type {
  CommandInput,
  CommandResult,
  CoreConfig,
  CoreContext,
  ProcessRunner,
  ResolvedProject,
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
let project: ResolvedProject

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'compose-mcp-ops-'))
  allowed = join(base, 'allowed')
  projectDir = join(allowed, 'demo')
  mkdirSync(projectDir, { recursive: true })
  writeFileSync(
    join(projectDir, 'compose.yaml'),
    'services:\n  web:\n    image: alpine:3.20\n  db:\n    image: alpine:3.20\n',
  )
  project = {
    name: 'demo',
    directory: projectDir,
    composeFile: join(projectDir, 'compose.yaml'),
  }
})

afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

function createConfig(overrides: Partial<CoreConfig> = {}): CoreConfig {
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
    ...overrides,
  }
}

function createContext(runner: ProcessRunner, config: CoreConfig = createConfig()): CoreContext {
  return { config, runner }
}

function expectFailure(
  result: { ok: boolean; error?: { code: string } },
  code: string,
): void {
  expect(result.ok).toBe(false)
  expect(result.error?.code).toBe(code)
}

describe('buildUpArgs', () => {
  it('по умолчанию запускает detach', () => {
    expect(buildUpArgs({})).toEqual(['compose', 'up', '--detach'])
  })

  it('добавляет флаги и сервисы', () => {
    expect(buildUpArgs({ build: true, removeOrphans: true, services: ['web', 'db'] })).toEqual([
      'compose',
      'up',
      '--detach',
      '--build',
      '--remove-orphans',
      'web',
      'db',
    ])
  })

  it('уважает detach false', () => {
    expect(buildUpArgs({ detach: false })).toEqual(['compose', 'up'])
  })
})

describe('buildDownArgs', () => {
  it('по умолчанию не удаляет данные', () => {
    expect(buildDownArgs({})).toEqual(['compose', 'down'])
  })

  it('добавляет удаление томов и образов', () => {
    expect(buildDownArgs({ removeVolumes: true, removeImages: true })).toEqual([
      'compose',
      'down',
      '--volumes',
      '--rmi',
      'all',
    ])
  })
})

describe('buildStopArgs', () => {
  it('по умолчанию только останавливает сервисы', () => {
    expect(buildStopArgs({})).toEqual(['compose', 'stop'])
  })

  it('добавляет список сервисов', () => {
    expect(buildStopArgs({ services: ['web', 'db'] })).toEqual([
      'compose',
      'stop',
      'web',
      'db',
    ])
  })

  it('с removeContainers собирает rm --stop --force', () => {
    expect(buildStopArgs({ services: ['web'], removeContainers: true })).toEqual([
      'compose',
      'rm',
      '--stop',
      '--force',
      'web',
    ])
  })
})

describe('buildBuildArgs, buildPullArgs, buildRestartArgs', () => {
  it('собирает build', () => {
    expect(buildBuildArgs({ noCache: true, services: ['web'] })).toEqual([
      'compose',
      'build',
      '--no-cache',
      'web',
    ])
  })

  it('собирает pull', () => {
    expect(buildPullArgs({ services: ['web'] })).toEqual(['compose', 'pull', 'web'])
  })

  it('собирает restart', () => {
    expect(buildRestartArgs({})).toEqual(['compose', 'restart'])
  })
})

describe('buildLogsArgs', () => {
  it('подставляет tail по умолчанию', () => {
    expect(buildLogsArgs({}, 200)).toEqual([
      'compose',
      'logs',
      '--no-color',
      '--tail',
      '200',
    ])
  })

  it('добавляет since, timestamps и сервисы', () => {
    expect(
      buildLogsArgs({ since: '10m', timestamps: true, services: ['web'], tail: 50 }, 200),
    ).toEqual([
      'compose',
      'logs',
      '--no-color',
      '--tail',
      '50',
      '--timestamps',
      '--since',
      '10m',
      'web',
    ])
  })
})

describe('buildExecArgs', () => {
  it('передаёт команду массивом без shell', () => {
    expect(buildExecArgs({ service: 'web', command: ['echo', 'hi'] })).toEqual([
      'compose',
      'exec',
      '-T',
      'web',
      'echo',
      'hi',
    ])
  })

  it('добавляет workdir', () => {
    expect(
      buildExecArgs({ service: 'web', command: ['pwd'], workdir: '/app' }),
    ).toEqual(['compose', 'exec', '-T', '--workdir', '/app', 'web', 'pwd'])
  })
})

describe('buildConfigArgs', () => {
  it('собирает аргументы с сервисами и без', () => {
    expect(buildConfigArgs({})).toEqual(['compose', 'config', '--format', 'json'])
    expect(buildConfigArgs({ services: ['web'] })).toEqual([
      'compose',
      'config',
      '--format',
      'json',
      'web',
    ])
  })
})

describe('исполнение операций', () => {
  it('up использует longTimeoutMs', async () => {
    const runner = new FakeRunner({ stdout: 'up' })
    const result = await upForProject(project, { services: ['web'] }, createContext(runner))

    expect(result.ok).toBe(true)
    expect(runner.calls[0]?.timeoutMs).toBe(3000)
    expect(runner.calls[0]?.args).toEqual(['compose', 'up', '--detach', 'web'])
  })

  it('up отклоняет недопустимое имя сервиса', async () => {
    const runner = new FakeRunner()
    const result = await upForProject(project, { services: ['bad name'] }, createContext(runner))

    expectFailure(result, 'GUARD_VIOLATION')
    expect(runner.calls).toHaveLength(0)
  })

  it('up отклоняет сервис, которого нет в compose-файле', async () => {
    const runner = new FakeRunner()
    const result = await upForProject(
      project,
      { services: ['missing'] },
      createContext(runner),
    )

    expectFailure(result, 'GUARD_VIOLATION')
    expect(runner.calls).toHaveLength(0)
  })

  it('build использует longTimeoutMs', async () => {
    const runner = new FakeRunner()
    await buildForProject(project, { noCache: true }, createContext(runner))
    expect(runner.calls[0]?.timeoutMs).toBe(3000)
  })

  it('pull и restart используют defaultTimeoutMs', async () => {
    const pullRunner = new FakeRunner()
    const restartRunner = new FakeRunner()
    await pullForProject(project, {}, createContext(pullRunner))
    await restartForProject(project, {}, createContext(restartRunner))

    expect(pullRunner.calls[0]?.timeoutMs).toBe(2000)
    expect(restartRunner.calls[0]?.timeoutMs).toBe(2000)
  })

  it('down с томами запрещён без allowDestructive', async () => {
    const runner = new FakeRunner()
    const result = await downForProject(project, { removeVolumes: true }, createContext(runner))

    expectFailure(result, 'DESTRUCTIVE_DISABLED')
    expect(runner.calls).toHaveLength(0)
  })

  it('down с томами разрешён при allowDestructive', async () => {
    const runner = new FakeRunner()
    const config = createConfig({ allowDestructive: true })
    const result = await downForProject(
      project,
      { removeVolumes: true, removeImages: true },
      createContext(runner, config),
    )

    expect(result.ok).toBe(true)
    expect(runner.calls[0]?.args).toEqual(['compose', 'down', '--volumes', '--rmi', 'all'])
  })

  it('stop останавливает сервис, не удаляя контейнер', async () => {
    const runner = new FakeRunner()
    const result = await stopForProject(project, { services: ['web'] }, createContext(runner))

    expect(result.ok).toBe(true)
    expect(runner.calls[0]?.args).toEqual(['compose', 'stop', 'web'])
    expect(runner.calls[0]?.timeoutMs).toBe(2000)
  })

  it('stop с удалением контейнеров запрещён без allowDestructive', async () => {
    const runner = new FakeRunner()
    const result = await stopForProject(
      project,
      { services: ['web'], removeContainers: true },
      createContext(runner),
    )

    expectFailure(result, 'DESTRUCTIVE_DISABLED')
    expect(runner.calls).toHaveLength(0)
  })

  it('stop с удалением контейнеров разрешён при allowDestructive', async () => {
    const runner = new FakeRunner()
    const config = createConfig({ allowDestructive: true })
    const result = await stopForProject(
      project,
      { services: ['web'], removeContainers: true },
      createContext(runner, config),
    )

    expect(result.ok).toBe(true)
    expect(runner.calls[0]?.args).toEqual(['compose', 'rm', '--stop', '--force', 'web'])
  })

  it('stop с удалением контейнеров требует явный список сервисов', async () => {
    const runner = new FakeRunner()
    const config = createConfig({ allowDestructive: true })
    const result = await stopForProject(
      project,
      { removeContainers: true },
      createContext(runner, config),
    )

    expectFailure(result, 'GUARD_VIOLATION')
    expect(runner.calls).toHaveLength(0)
  })

  it('stop отклоняет неизвестный сервис', async () => {
    const runner = new FakeRunner()
    const result = await stopForProject(
      project,
      { services: ['missing'] },
      createContext(runner),
    )

    expectFailure(result, 'GUARD_VIOLATION')
    expect(runner.calls).toHaveLength(0)
  })

  it('exec запрещён без allowExec', async () => {
    const runner = new FakeRunner()
    const result = await execForProject(
      project,
      { service: 'web', command: ['echo', 'hi'] },
      createContext(runner),
    )

    expectFailure(result, 'EXEC_DISABLED')
    expect(runner.calls).toHaveLength(0)
  })

  it('exec разрешён при allowExec', async () => {
    const runner = new FakeRunner({ stdout: 'hi' })
    const config = createConfig({ allowExec: true })
    const result = await execForProject(
      project,
      { service: 'web', command: ['echo', 'hi'] },
      createContext(runner, config),
    )

    expect(result.ok).toBe(true)
    expect(runner.calls[0]?.args).toEqual(['compose', 'exec', '-T', 'web', 'echo', 'hi'])
    expect(runner.calls[0]?.timeoutMs).toBe(2000)
  })

  it('exec отклоняет выход workdir через ..', async () => {
    const config = createConfig({ allowExec: true })
    const result = await execForProject(
      project,
      { service: 'web', command: ['pwd'], workdir: '/app/../etc' },
      createContext(new FakeRunner(), config),
    )

    expectFailure(result, 'GUARD_VIOLATION')
  })

  it('exec отклоняет пустую команду', async () => {
    const config = createConfig({ allowExec: true })
    const result = await execForProject(
      project,
      { service: 'web', command: [] },
      createContext(new FakeRunner(), config),
    )

    expectFailure(result, 'GUARD_VIOLATION')
  })

  it('logs применяет tail по умолчанию и проверяет границы', async () => {
    const runner = new FakeRunner()
    await logsForProject(project, {}, createContext(runner))
    expect(runner.calls[0]?.args).toEqual(['compose', 'logs', '--no-color', '--tail', '200'])

    const tooLarge = await logsForProject(project, { tail: 10_000 }, createContext(runner))
    expectFailure(tooLarge, 'GUARD_VIOLATION')
  })

  it('logs отклоняет недопустимый since', async () => {
    const result = await logsForProject(
      project,
      { since: '$(rm -rf /)' },
      createContext(new FakeRunner()),
    )
    expectFailure(result, 'GUARD_VIOLATION')
  })

  it('config разбирает JSON и использует shortTimeoutMs', async () => {
    const runner = new FakeRunner({ stdout: '{"services":{"web":{}}}' })
    const result = await configForProject(project, {}, createContext(runner))

    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('ожидался успешный результат')
    }
    expect(result.data.config).toEqual({ services: { web: {} } })
    expect(runner.calls[0]?.timeoutMs).toBe(1000)
  })

  it('config отклоняет JSON-массив', async () => {
    const runner = new FakeRunner({ stdout: '[]' })
    const result = await configForProject(project, {}, createContext(runner))
    expectFailure(result, 'COMMAND_FAILED')
  })

  it('listProjects находит проект в allowedRoots', async () => {
    const config = createConfig({ projects: {} })
    const result = await listProjects(createContext(new FakeRunner(), config))

    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('ожидался успешный результат')
    }
    expect(result.data.projects).toEqual([
      { name: 'demo', directory: projectDir, composeFile: join(projectDir, 'compose.yaml') },
    ])
  })
})
