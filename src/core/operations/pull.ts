import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import type { CommandOperationData } from './command.js'
import { failure } from './result.js'
import { validateServices } from './services.js'

export interface PullParams {
  project: string
  services?: string[]
}

export function buildPullArgs(params: Omit<PullParams, 'project'>): string[] {
  const args = ['compose', 'pull']
  if (params.services !== undefined && params.services.length > 0) {
    args.push(...params.services)
  }
  return args
}

export async function pullForProject(
  project: ResolvedProject,
  params: Omit<PullParams, 'project'>,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    validateServices(project, params.services, ctx.config)
    return await runComposeCommand(
      project,
      buildPullArgs(params),
      ctx,
      ctx.config.defaultTimeoutMs,
    )
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}

export async function pull(
  params: PullParams,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await pullForProject(project, params, ctx)
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
