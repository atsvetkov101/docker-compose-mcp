import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import type { CommandOperationData } from './command.js'
import { failure } from './result.js'
import { validateServices } from './services.js'

export interface RestartParams {
  project: string
  services?: string[]
}

export function buildRestartArgs(params: Omit<RestartParams, 'project'>): string[] {
  const args = ['compose', 'restart']
  if (params.services !== undefined && params.services.length > 0) {
    args.push(...params.services)
  }
  return args
}

export async function restartForProject(
  project: ResolvedProject,
  params: Omit<RestartParams, 'project'>,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    validateServices(project, params.services, ctx.config)
    return await runComposeCommand(
      project,
      buildRestartArgs(params),
      ctx,
      ctx.config.defaultTimeoutMs,
    )
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}

export async function restart(
  params: RestartParams,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await restartForProject(project, params, ctx)
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
