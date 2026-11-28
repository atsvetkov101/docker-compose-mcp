import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import { ConfigError } from './errors.js'
import type { CoreConfig, LogLevel } from './types.js'

export const DEFAULT_COMPOSE_FILE_NAMES = [
  'compose.yaml',
  'compose.yml',
  'docker-compose.yml',
  'docker-compose.yaml',
] as const

const configFileSchema = z.strictObject({
  allowedRoots: z.array(z.string().min(1)).optional(),
  projects: z.record(z.string(), z.string()).optional(),
  shortTimeoutMs: z.number().int().positive().optional(),
  defaultTimeoutMs: z.number().int().positive().optional(),
  longTimeoutMs: z.number().int().positive().optional(),
  maxOutputBytes: z.number().int().positive().optional(),
  allowExec: z.boolean().optional(),
  allowDestructive: z.boolean().optional(),
  dockerBinary: z.string().min(1).optional(),
  composeFileNames: z.array(z.string().min(1)).optional(),
  scanDepth: z.number().int().min(0).max(10).optional(),
  logsDefaultTail: z.number().int().min(0).optional(),
  logsMaxTail: z.number().int().positive().optional(),
  logLevel: z.enum(['off', 'error', 'info', 'debug']).optional(),
  logMaxStringLength: z.number().int().positive().optional(),
})

type ConfigFile = z.infer<typeof configFileSchema>

function readConfigFile(configPath: string, cwd: string): ConfigFile {
  const absolutePath = resolve(cwd, configPath)
  let raw: string
  try {
    raw = readFileSync(absolutePath, 'utf8')
  } catch (error) {
    throw new ConfigError(`Не удалось прочитать конфигурационный файл: ${absolutePath}`, {
      cause: error instanceof Error ? error.message : String(error),
    })
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new ConfigError(`Конфигурационный файл содержит некорректный JSON: ${absolutePath}`, {
      cause: error instanceof Error ? error.message : String(error),
    })
  }

  const result = configFileSchema.safeParse(parsed)
  if (!result.success) {
    throw new ConfigError(`Конфигурационный файл не прошёл валидацию: ${absolutePath}`, {
      issues: result.error.issues,
    })
  }
  return result.data
}

function parseBoolean(value: string | undefined, fallback: boolean, name: string): boolean {
  if (value === undefined || value === '') {
    return fallback
  }
  const normalized = value.trim().toLowerCase()
  if (['true', '1', 'yes', 'on'].includes(normalized)) {
    return true
  }
  if (['false', '0', 'no', 'off'].includes(normalized)) {
    return false
  }
  throw new ConfigError(`Переменная ${name} должна быть булевым значением, получено: ${value}`)
}

function parseLogLevel(value: string | undefined, fallback: LogLevel): LogLevel {
  if (value === undefined || value === '') {
    return fallback
  }
  const normalized = value.trim().toLowerCase()
  if (normalized === 'off' || normalized === 'error' || normalized === 'info' || normalized === 'debug') {
    return normalized
  }
  throw new ConfigError(
    `Переменная COMPOSE_MCP_LOG_LEVEL должна быть одним из off, error, info, debug, получено: ${value}`,
  )
}

function parsePositiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value === '') {
    return fallback
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ConfigError(`Переменная ${name} должна быть положительным целым числом, получено: ${value}`)
  }
  return parsed
}

function parseAllowedRoots(
  envValue: string | undefined,
  fileValue: string[] | undefined,
  cwd: string,
): string[] {
  const rawRoots =
    envValue !== undefined && envValue !== ''
      ? envValue.split(';').map((item) => item.trim())
      : (fileValue ?? [cwd])
  const roots = rawRoots.filter((item) => item !== '').map((item) => resolve(cwd, item))
  if (roots.length === 0) {
    throw new ConfigError('Список allowedRoots не может быть пустым')
  }
  return roots
}

function parseProjects(
  envValue: string | undefined,
  fileValue: Record<string, string> | undefined,
  cwd: string,
): Record<string, string> {
  let source: Record<string, string>
  if (envValue !== undefined && envValue !== '') {
    let parsed: unknown
    try {
      parsed = JSON.parse(envValue)
    } catch (error) {
      throw new ConfigError('Переменная COMPOSE_MCP_PROJECTS содержит некорректный JSON', {
        cause: error instanceof Error ? error.message : String(error),
      })
    }
    const result = z.record(z.string(), z.string()).safeParse(parsed)
    if (!result.success) {
      throw new ConfigError('Переменная COMPOSE_MCP_PROJECTS должна быть объектом имя-путь', {
        issues: result.error.issues,
      })
    }
    source = result.data
  } else {
    source = fileValue ?? {}
  }

  const projects: Record<string, string> = {}
  for (const [name, path] of Object.entries(source)) {
    projects[name] = resolve(cwd, path)
  }
  return projects
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): CoreConfig {
  const fileConfig =
    env.COMPOSE_MCP_CONFIG !== undefined && env.COMPOSE_MCP_CONFIG !== ''
      ? readConfigFile(env.COMPOSE_MCP_CONFIG, cwd)
      : {}

  const logsDefaultTail = parsePositiveInt(
    env.COMPOSE_MCP_LOGS_DEFAULT_TAIL,
    fileConfig.logsDefaultTail ?? 200,
    'COMPOSE_MCP_LOGS_DEFAULT_TAIL',
  )
  const logsMaxTail = parsePositiveInt(
    env.COMPOSE_MCP_LOGS_MAX_TAIL,
    fileConfig.logsMaxTail ?? 5000,
    'COMPOSE_MCP_LOGS_MAX_TAIL',
  )

  if (logsDefaultTail > logsMaxTail) {
    throw new ConfigError('COMPOSE_MCP_LOGS_DEFAULT_TAIL не может превышать COMPOSE_MCP_LOGS_MAX_TAIL')
  }

  return {
    allowedRoots: parseAllowedRoots(env.COMPOSE_MCP_ALLOWED_ROOTS, fileConfig.allowedRoots, cwd),
    projects: parseProjects(env.COMPOSE_MCP_PROJECTS, fileConfig.projects, cwd),
    shortTimeoutMs: parsePositiveInt(
      env.COMPOSE_MCP_SHORT_TIMEOUT_MS,
      fileConfig.shortTimeoutMs ?? 30_000,
      'COMPOSE_MCP_SHORT_TIMEOUT_MS',
    ),
    defaultTimeoutMs: parsePositiveInt(
      env.COMPOSE_MCP_TIMEOUT_MS,
      fileConfig.defaultTimeoutMs ?? 120_000,
      'COMPOSE_MCP_TIMEOUT_MS',
    ),
    longTimeoutMs: parsePositiveInt(
      env.COMPOSE_MCP_LONG_TIMEOUT_MS,
      fileConfig.longTimeoutMs ?? 900_000,
      'COMPOSE_MCP_LONG_TIMEOUT_MS',
    ),
    maxOutputBytes: parsePositiveInt(
      env.COMPOSE_MCP_MAX_OUTPUT_BYTES,
      fileConfig.maxOutputBytes ?? 1_048_576,
      'COMPOSE_MCP_MAX_OUTPUT_BYTES',
    ),
    allowExec: parseBoolean(env.COMPOSE_MCP_ALLOW_EXEC, fileConfig.allowExec ?? false, 'COMPOSE_MCP_ALLOW_EXEC'),
    allowDestructive: parseBoolean(
      env.COMPOSE_MCP_ALLOW_DESTRUCTIVE,
      fileConfig.allowDestructive ?? false,
      'COMPOSE_MCP_ALLOW_DESTRUCTIVE',
    ),
    dockerBinary: env.COMPOSE_MCP_DOCKER_BIN ?? fileConfig.dockerBinary ?? 'docker',
    composeFileNames: fileConfig.composeFileNames ?? [...DEFAULT_COMPOSE_FILE_NAMES],
    scanDepth: fileConfig.scanDepth ?? 2,
    logsDefaultTail,
    logsMaxTail,
    logLevel: parseLogLevel(env.COMPOSE_MCP_LOG_LEVEL, fileConfig.logLevel ?? 'info'),
    logMaxStringLength: parsePositiveInt(
      env.COMPOSE_MCP_LOG_MAX_STRING_LENGTH,
      fileConfig.logMaxStringLength ?? 512,
      'COMPOSE_MCP_LOG_MAX_STRING_LENGTH',
    ),
  }
}
