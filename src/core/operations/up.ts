import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import type { CommandOperationData } from './command.js'
import { failure } from './result.js'
import { validateServices } from './services.js'

export interface UpParams {
  project: string
  services?: string[]
  detach?: boolean
  build?: boolean
  removeOrphans?: boolean
}

export function buildUpArgs(params: Omit<UpParams, 'project'>): string[] {
  const args = ['compose', 'up']
  if (params.detach !== false) {
    args.push('--detach')
  }
  if (params.build === true) {
    args.push('--build')
  }
  if (params.removeOrphans === true) {
    args.push('--remove-orphans')
  }
  if (params.services !== undefined && params.services.length > 0) {
    args.push(...params.services)
  }
  return args
}

export async function upForProject(
  project: ResolvedProject,
  params: Omit<UpParams, 'project'>,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    validateServices(project, params.services, ctx.config)
    return await runComposeCommand(
      project,
      buildUpArgs(params),
      ctx,
      ctx.config.longTimeoutMs,
    )
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}

export async function up(
  params: UpParams,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await upForProject(project, params, ctx)
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
