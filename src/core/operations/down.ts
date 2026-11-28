import { DestructiveDisabledError } from '../errors.js'
import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import type { CommandOperationData } from './command.js'
import { failure } from './result.js'

export interface DownParams {
  project: string
  removeVolumes?: boolean
  removeImages?: boolean
}

export function buildDownArgs(params: Omit<DownParams, 'project'>): string[] {
  const args = ['compose', 'down']
  if (params.removeVolumes === true) {
    args.push('--volumes')
  }
  if (params.removeImages === true) {
    args.push('--rmi', 'all')
  }
  return args
}

export async function downForProject(
  project: ResolvedProject,
  params: Omit<DownParams, 'project'>,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    if (
      (params.removeVolumes === true || params.removeImages === true) &&
      !ctx.config.allowDestructive
    ) {
      throw new DestructiveDisabledError(
        'Разрушающая операция запрещена: включите allowDestructive',
        {
          removeVolumes: params.removeVolumes,
          removeImages: params.removeImages,
        },
      )
    }

    return await runComposeCommand(
      project,
      buildDownArgs(params),
      ctx,
      ctx.config.defaultTimeoutMs,
    )
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}

export async function down(
  params: DownParams,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await downForProject(project, params, ctx)
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
