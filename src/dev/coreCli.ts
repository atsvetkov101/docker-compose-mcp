#!/usr/bin/env node
import { loadConfig } from '../core/config.js'
import { serializeError } from '../core/errors.js'
import { configureLogger } from '../core/logger.js'
import { buildForProject } from '../core/operations/build.js'
import { configForProject } from '../core/operations/config.js'
import { downForProject } from '../core/operations/down.js'
import { execForProject } from '../core/operations/exec.js'
import { listProjects } from '../core/operations/listProjects.js'
import { logsForProject } from '../core/operations/logs.js'
import { psForProject } from '../core/operations/ps.js'
import { pullForProject } from '../core/operations/pull.js'
import { restartForProject } from '../core/operations/restart.js'
import { stopForProject } from '../core/operations/stop.js'
import { upForProject } from '../core/operations/up.js'
import { resolveProject, resolveProjectByDirectory } from '../core/projectResolver.js'
import { SpawnProcessRunner } from '../core/runner.js'
import type {
  CoreConfig,
  CoreContext,
  OperationResult,
  ResolvedProject,
} from '../core/types.js'

interface ParsedCommand {
  command: string | undefined
  flags: Map<string, string | true>
  positionals: string[]
}

const BOOLEAN_FLAGS = new Set([
  'all',
  'help',
  'volumes',
  'images',
  'no-cache',
  'build',
  'orphans',
  'timestamps',
  'no-detach',
  'remove-containers',
])

function parseArgv(argv: readonly string[]): ParsedCommand {
  const [command, ...rest] = argv
  const flags = new Map<string, string | true>()
  const positionals: string[] = []

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index]
    if (token === undefined) {
      continue
    }

    if (token === '--') {
      positionals.push(...rest.slice(index + 1))
      break
    }

    if (!token.startsWith('--')) {
      positionals.push(token)
      continue
    }

    const withoutPrefix = token.slice(2)
    const equalsIndex = withoutPrefix.indexOf('=')
    if (equalsIndex >= 0) {
      flags.set(withoutPrefix.slice(0, equalsIndex), withoutPrefix.slice(equalsIndex + 1))
      continue
    }

    if (BOOLEAN_FLAGS.has(withoutPrefix)) {
      flags.set(withoutPrefix, true)
      continue
    }

    const next = rest[index + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags.set(withoutPrefix, next)
      index += 1
      continue
    }

    flags.set(withoutPrefix, true)
  }

  return { command, flags, positionals }
}

function readRequiredString(flags: Map<string, string | true>, name: string): string {
  const value = flags.get(name)
  if (typeof value !== 'string' || value === '') {
    throw new Error(`Не указан обязательный параметр --${name}`)
  }
  return value
}

function readOptionalString(flags: Map<string, string | true>, name: string): string | undefined {
  const value = flags.get(name)
  return typeof value === 'string' && value !== '' ? value : undefined
}

function readOptionalNumber(flags: Map<string, string | true>, name: string): number | undefined {
  const value = flags.get(name)
  if (value === undefined) {
    return undefined
  }
  if (typeof value !== 'string') {
    throw new Error(`Параметр --${name} требует значения`)
  }
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) {
    throw new Error(`Параметр --${name} должен быть числом, получено: ${value}`)
  }
  return parsed
}

function readServices(flags: Map<string, string | true>): string[] | undefined {
  const value = flags.get('services')
  if (typeof value !== 'string' || value.trim() === '') {
    return undefined
  }
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
}

function resolveCliProject(parsed: ParsedCommand, config: CoreConfig): ResolvedProject {
  const directory = parsed.flags.get('dir')
  if (typeof directory === 'string') {
    return resolveProjectByDirectory(directory, config)
  }
  return resolveProject(readRequiredString(parsed.flags, 'project'), config)
}

function printResult(result: OperationResult<unknown>): number {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  return result.ok ? 0 : 1
}

function printUsage(): void {
  process.stderr.write(
    [
      'Использование:',
      '  npm run core:cli -- list-projects',
      '  npm run core:cli -- ps --project <name> [--all]',
      '  npm run core:cli -- config --project <name> [--services web,db]',
      '  npm run core:cli -- up --project <name> [--services web] [--no-detach] [--build] [--orphans]',
      '  npm run core:cli -- down --project <name> [--volumes] [--images]',
      '  npm run core:cli -- build --project <name> [--services web] [--no-cache]',
      '  npm run core:cli -- pull --project <name> [--services web]',
      '  npm run core:cli -- restart --project <name> [--services web]',
      '  npm run core:cli -- stop --project <name> [--services web] [--remove-containers]',
      '  npm run core:cli -- logs --project <name> [--services web] [--tail 200] [--since 10m] [--timestamps]',
      '  npm run core:cli -- exec --project <name> --service web [--workdir /app] -- <command...>',
      '',
      'Общие параметры:',
      '  --project <name>  имя проекта из конфигурации или найденного в allowedRoots',
      '  --dir <path>      прямой путь к каталогу проекта, проверяется pathGuard',
      '  --services a,b    список сервисов через запятую',
      '',
    ].join('\n'),
  )
}

async function runListProjects(ctx: CoreContext): Promise<number> {
  return printResult(await listProjects(ctx))
}

async function runPs(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await psForProject(project, { all: parsed.flags.get('all') === true }, ctx),
  )
}

async function runConfig(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await configForProject(project, { services: readServices(parsed.flags) }, ctx),
  )
}

async function runUp(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await upForProject(
      project,
      {
        services: readServices(parsed.flags),
        detach: parsed.flags.get('no-detach') !== true,
        build: parsed.flags.get('build') === true,
        removeOrphans: parsed.flags.get('orphans') === true,
      },
      ctx,
    ),
  )
}

async function runDown(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await downForProject(
      project,
      {
        removeVolumes: parsed.flags.get('volumes') === true,
        removeImages: parsed.flags.get('images') === true,
      },
      ctx,
    ),
  )
}

async function runBuild(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await buildForProject(
      project,
      {
        services: readServices(parsed.flags),
        noCache: parsed.flags.get('no-cache') === true,
      },
      ctx,
    ),
  )
}

async function runPull(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await pullForProject(project, { services: readServices(parsed.flags) }, ctx),
  )
}

async function runRestart(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await restartForProject(project, { services: readServices(parsed.flags) }, ctx),
  )
}

async function runStop(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await stopForProject(
      project,
      {
        services: readServices(parsed.flags),
        removeContainers: parsed.flags.get('remove-containers') === true,
      },
      ctx,
    ),
  )
}

async function runLogs(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  return printResult(
    await logsForProject(
      project,
      {
        services: readServices(parsed.flags),
        tail: readOptionalNumber(parsed.flags, 'tail'),
        since: readOptionalString(parsed.flags, 'since'),
        timestamps: parsed.flags.get('timestamps') === true,
      },
      ctx,
    ),
  )
}

async function runExec(parsed: ParsedCommand, ctx: CoreContext): Promise<number> {
  const project = resolveCliProject(parsed, ctx.config)
  if (parsed.positionals.length === 0) {
    throw new Error('Для exec укажите команду после --')
  }
  return printResult(
    await execForProject(
      project,
      {
        service: readRequiredString(parsed.flags, 'service'),
        command: parsed.positionals,
        workdir: readOptionalString(parsed.flags, 'workdir'),
      },
      ctx,
    ),
  )
}

async function main(): Promise<number> {
  const parsed = parseArgv(process.argv.slice(2))

  if (parsed.command === undefined) {
    printUsage()
    return 2
  }

  if (parsed.flags.has('help')) {
    printUsage()
    return 0
  }

  const config = loadConfig()
  configureLogger(config.logLevel)
  const ctx: CoreContext = { config, runner: new SpawnProcessRunner() }

  switch (parsed.command) {
    case 'list-projects':
      return await runListProjects(ctx)
    case 'ps':
      return await runPs(parsed, ctx)
    case 'config':
      return await runConfig(parsed, ctx)
    case 'up':
      return await runUp(parsed, ctx)
    case 'down':
      return await runDown(parsed, ctx)
    case 'build':
      return await runBuild(parsed, ctx)
    case 'pull':
      return await runPull(parsed, ctx)
    case 'restart':
      return await runRestart(parsed, ctx)
    case 'stop':
      return await runStop(parsed, ctx)
    case 'logs':
      return await runLogs(parsed, ctx)
    case 'exec':
      return await runExec(parsed, ctx)
    default:
      throw new Error(`Неизвестная команда: ${parsed.command}`)
  }
}

try {
  process.exitCode = await main()
} catch (error) {
  const serialized = serializeError(error)
  process.stderr.write(`${JSON.stringify(serialized, null, 2)}\n`)
  process.exitCode = 2
}
