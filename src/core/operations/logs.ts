import { assertSince } from '../argGuard.js'
import { GuardViolationError } from '../errors.js'
import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import type { CommandOperationData } from './command.js'
import { failure } from './result.js'
import { validateServices } from './services.js'

export interface LogsParams {
  project: string
  services?: string[]
  tail?: number
  since?: string
  timestamps?: boolean
}

export function buildLogsArgs(
  params: Omit<LogsParams, 'project'>,
  defaultTail: number,
): string[] {
  const tail = params.tail ?? defaultTail
  const args = ['compose', 'logs', '--no-color', '--tail', String(tail)]
  if (params.timestamps === true) {
    args.push('--timestamps')
  }
  if (params.since !== undefined) {
    args.push('--since', params.since)
  }
  if (params.services !== undefined && params.services.length > 0) {
    args.push(...params.services)
  }
  return args
}

function resolveTail(tail: number | undefined, ctx: CoreContext): number {
  const value = tail ?? ctx.config.logsDefaultTail
  if (!Number.isInteger(value) || value < 0 || value > ctx.config.logsMaxTail) {
    throw new GuardViolationError(
      `tail должен быть целым числом от 0 до ${ctx.config.logsMaxTail}`,
      { tail: value, max: ctx.config.logsMaxTail },
    )
  }
  return value
}

export async function logsForProject(
  project: ResolvedProject,
  params: Omit<LogsParams, 'project'>,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    validateServices(project, params.services, ctx.config)
    if (params.since !== undefined) {
      assertSince(params.since)
    }
    const tail = resolveTail(params.tail, ctx)

    return await runComposeCommand(
      project,
      buildLogsArgs({ ...params, tail }, ctx.config.logsDefaultTail),
      ctx,
      ctx.config.defaultTimeoutMs,
    )
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}

export async function logs(
  params: LogsParams,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await logsForProject(project, params, ctx)
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
