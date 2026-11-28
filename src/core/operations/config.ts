import { CommandFailedError } from '../errors.js'
import { resolveProject } from '../projectResolver.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { runComposeCommand } from './command.js'
import { failure } from './result.js'
import { validateServices } from './services.js'

export interface ConfigParams {
  project: string
  services?: string[]
}

export interface ComposeConfigData {
  project: string
  config: Record<string, unknown>
  truncated: boolean
}

export function buildConfigArgs(params: { services?: string[] }): string[] {
  const args = ['compose', 'config', '--format', 'json']
  if (params.services !== undefined && params.services.length > 0) {
    args.push(...params.services)
  }
  return args
}

export function parseConfigOutput(stdout: string): Record<string, unknown> {
  const trimmed = stdout.trim()
  if (trimmed === '') {
    throw new CommandFailedError('Пустой вывод docker compose config')
  }

  const parsed: unknown = JSON.parse(trimmed)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new CommandFailedError('Ожидался JSON-объект в выводе docker compose config')
  }
  return parsed as Record<string, unknown>
}

export async function configForProject(
  project: ResolvedProject,
  params: { services?: string[] },
  ctx: CoreContext,
): Promise<OperationResult<ComposeConfigData>> {
  const startedAt = Date.now()

  try {
    validateServices(project, params.services, ctx.config)
    const result = await runComposeCommand(
      project,
      buildConfigArgs(params),
      ctx,
      ctx.config.shortTimeoutMs,
    )

    if (!result.ok) {
      return result
    }

    return {
      ok: true,
      data: {
        project: project.name,
        config: parseConfigOutput(result.data.stdout),
        truncated: result.data.truncated,
      },
      meta: result.meta,
    }
  } catch (error) {
    return failure<ComposeConfigData>(error, startedAt)
  }
}

export async function config(
  params: ConfigParams,
  ctx: CoreContext,
): Promise<OperationResult<ComposeConfigData>> {
  const startedAt = Date.now()

  try {
    const project = resolveProject(params.project, ctx.config)
    return await configForProject(project, { services: params.services }, ctx)
  } catch (error) {
    return failure<ComposeConfigData>(error, startedAt)
  }
}
