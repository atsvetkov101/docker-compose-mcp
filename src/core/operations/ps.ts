import { assertArgsSafe, assertValidIdentifier } from '../argGuard.js'
import { CommandFailedError, CommandTimeoutError } from '../errors.js'
import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { failure } from './result.js'

export interface PsParams {
  project: string
  all?: boolean
}

export interface PsEntry {
  readonly [key: string]: unknown
}

export interface PsData {
  project: string
  entries: PsEntry[]
  truncated: boolean
}

export function buildPsArgs(params: { all?: boolean }): string[] {
  const args = ['compose', 'ps', '--format', 'json']
  if (params.all === true) {
    args.push('--all')
  }
  return args
}

export function parsePsOutput(stdout: string): PsEntry[] {
  const trimmed = stdout.trim()
  if (trimmed === '') {
    return []
  }

  if (trimmed.startsWith('[')) {
    const parsed: unknown = JSON.parse(trimmed)
    if (!Array.isArray(parsed)) {
      throw new CommandFailedError('Ожидался JSON-массив в выводе docker compose ps')
    }
    return parsed as PsEntry[]
  }

  const entries: PsEntry[] = []
  for (const line of trimmed.split(/\r?\n/)) {
    const candidate = line.trim()
    if (candidate === '') {
      continue
    }
    const parsed: unknown = JSON.parse(candidate)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new CommandFailedError('Ожидался JSON-объект в строке вывода docker compose ps')
    }
    entries.push(parsed as PsEntry)
  }
  return entries
}

export async function psForProject(
  project: ResolvedProject,
  params: { all?: boolean },
  ctx: CoreContext,
): Promise<OperationResult<PsData>> {
  const startedAt = Date.now()

  try {
    const args = buildPsArgs(params)
    assertArgsSafe(args)

    const result = await ctx.runner.run({
      command: ctx.config.dockerBinary,
      args,
      cwd: project.directory,
      timeoutMs: ctx.config.shortTimeoutMs,
      maxOutputBytes: ctx.config.maxOutputBytes,
    })

    const meta = {
      durationMs: Date.now() - startedAt,
      command: [ctx.config.dockerBinary, ...args],
    }

    if (result.timedOut) {
      throw new CommandTimeoutError(
        `docker compose ps не завершился за ${ctx.config.shortTimeoutMs} мс`,
        { timeoutMs: ctx.config.shortTimeoutMs },
      )
    }

    if (result.exitCode !== 0) {
      throw new CommandFailedError(
        `docker compose ps завершился с кодом ${String(result.exitCode)}`,
        { exitCode: result.exitCode, stderr: result.stderr },
      )
    }

    return {
      ok: true,
      data: {
        project: project.name,
        entries: parsePsOutput(result.stdout),
        truncated: result.truncated,
      },
      meta,
    }
  } catch (error) {
    return failure<PsData>(error, startedAt)
  }
}

export async function ps(params: PsParams, ctx: CoreContext): Promise<OperationResult<PsData>> {
  const startedAt = Date.now()

  try {
    assertValidIdentifier(params.project, 'project')
    const project = resolveProject(params.project, ctx.config)
    return await psForProject(project, { all: params.all }, ctx)
  } catch (error) {
    return failure<PsData>(error, startedAt)
  }
}
