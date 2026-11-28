import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { CommandFailedError, GuardViolationError } from './errors.js'
import { assertPathAllowed } from './pathGuard.js'
import type { CoreConfig, ResolvedProject } from './types.js'

export interface ComposeFileContent {
  path: string
  text: string
  parsed: Record<string, unknown>
}

export function readComposeFile(
  project: ResolvedProject,
  config: CoreConfig,
): ComposeFileContent {
  const path = assertPathAllowed(project.composeFile, config.allowedRoots)

  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    throw new CommandFailedError(`Не удалось прочитать compose-файл: ${path}`, {
      cause: error instanceof Error ? error.message : String(error),
    })
  }

  let parsed: unknown
  try {
    parsed = parse(text)
  } catch (error) {
    throw new CommandFailedError(`Не удалось разобрать compose-файл: ${path}`, {
      cause: error instanceof Error ? error.message : String(error),
    })
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new CommandFailedError(`Compose-файл не содержит YAML-объект: ${path}`)
  }

  return { path, text, parsed: parsed as Record<string, unknown> }
}

export function listServiceNames(project: ResolvedProject, config: CoreConfig): string[] {
  const { parsed } = readComposeFile(project, config)

  if ('include' in parsed) {
    return []
  }

  const services = parsed.services
  if (typeof services !== 'object' || services === null || Array.isArray(services)) {
    return []
  }
  return Object.keys(services)
}

export function assertServicesExist(
  project: ResolvedProject,
  services: readonly string[],
  config: CoreConfig,
): void {
  if (services.length === 0) {
    return
  }

  const available = listServiceNames(project, config)
  if (available.length === 0) {
    return
  }

  const unknown = services.filter((service) => !available.includes(service))
  if (unknown.length > 0) {
    throw new GuardViolationError(
      `Сервисы отсутствуют в compose-файле: ${unknown.join(', ')}`,
      { unknown, available },
    )
  }
}
