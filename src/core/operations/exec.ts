import { assertContainerWorkdir, assertValidIdentifier } from '../argGuard.js'
import { assertServicesExist } from '../composeFile.js'
import { ExecDisabledError, GuardViolationError } from '../errors.js'
import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import type { CommandOperationData } from './command.js'
import { failure } from './result.js'

export interface ExecParams {
  project: string
  service: string
  command: string[]
  workdir?: string
}

export function buildExecArgs(params: Omit<ExecParams, 'project'>): string[] {
  const args = ['compose', 'exec', '-T']
  if (params.workdir !== undefined) {
    args.push('--workdir', params.workdir)
  }
  args.push(params.service, ...params.command)
  return args
}

function assertCommand(command: readonly string[]): void {
  if (command.length === 0) {
    throw new GuardViolationError('Команда exec не может быть пустой')
  }
  for (const part of command) {
    if (typeof part !== 'string' || part === '') {
      throw new GuardViolationError('Аргументы команды exec должны быть непустыми строками', {
        part,
      })
    }
  }
}

export async function execForProject(
  project: ResolvedProject,
  params: Omit<ExecParams, 'project'>,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    if (!ctx.config.allowExec) {
      throw new ExecDisabledError('exec запрещён: включите allowExec')
    }
    assertValidIdentifier(params.service, 'service')
    assertServicesExist(project, [params.service], ctx.config)
    assertCommand(params.command)
    if (params.workdir !== undefined) {
      assertContainerWorkdir(params.workdir)
    }

    return await runComposeCommand(
      project,
      buildExecArgs(params),
      ctx,
      ctx.config.defaultTimeoutMs,
    )
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}

export async function exec(
  params: ExecParams,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await execForProject(project, params, ctx)
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
