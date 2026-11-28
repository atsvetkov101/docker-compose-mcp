import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import type { CommandOperationData } from './command.js'
import { failure } from './result.js'
import { validateServices } from './services.js'

export interface BuildParams {
  project: string
  services?: string[]
  noCache?: boolean
}

export function buildBuildArgs(params: Omit<BuildParams, 'project'>): string[] {
  const args = ['compose', 'build']
  if (params.noCache === true) {
    args.push('--no-cache')
  }
  if (params.services !== undefined && params.services.length > 0) {
    args.push(...params.services)
  }
  return args
}

export async function buildForProject(
  project: ResolvedProject,
  params: Omit<BuildParams, 'project'>,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    validateServices(project, params.services, ctx.config)
    return await runComposeCommand(
      project,
      buildBuildArgs(params),
      ctx,
      ctx.config.longTimeoutMs,
    )
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}

export async function build(
  params: BuildParams,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await buildForProject(project, params, ctx)
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
