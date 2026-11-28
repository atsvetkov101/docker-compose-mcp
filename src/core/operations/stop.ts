import { DestructiveDisabledError, GuardViolationError } from '../errors.js'
import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import type { CommandOperationData } from './command.js'
import { failure } from './result.js'
import { validateServices } from './services.js'

export interface StopParams {
  project: string
  services?: string[]
  removeContainers?: boolean
}

/**
 * Собирает аргументы остановки сервисов.
 *
 * Без `removeContainers` выполняется `docker compose stop`: контейнеры останавливаются,
 * но сохраняются. С `removeContainers` выполняется `docker compose rm --stop --force`:
 * контейнеры выбранных сервисов останавливаются и удаляются.
 */
export function buildStopArgs(params: Omit<StopParams, 'project'>): string[] {
  const services = params.services ?? []
  if (params.removeContainers === true) {
    return ['compose', 'rm', '--stop', '--force', ...services]
  }
  return ['compose', 'stop', ...services]
}

export async function stopForProject(
  project: ResolvedProject,
  params: Omit<StopParams, 'project'>,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    validateServices(project, params.services, ctx.config)

    if (params.removeContainers === true) {
      if (!ctx.config.allowDestructive) {
        throw new DestructiveDisabledError(
          'Разрушающая операция запрещена: удаление контейнеров требует allowDestructive',
          { removeContainers: params.removeContainers },
        )
      }

      if (params.services === undefined || params.services.length === 0) {
        throw new GuardViolationError(
          'Удаление контейнеров требует явного списка services',
          { removeContainers: params.removeContainers },
        )
      }
    }

    return await runComposeCommand(
      project,
      buildStopArgs(params),
      ctx,
      ctx.config.defaultTimeoutMs,
    )
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}

export async function stop(
  params: StopParams,
  ctx: CoreContext,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await stopForProject(project, params, ctx)
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
