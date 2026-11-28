import { serializeError } from '../core/errors.js'
import type { SerializedError } from '../core/errors.js'
import { getLogLevel, logDebug, logError, logInfo } from '../core/logger.js'
import type { CoreConfig } from '../core/types.js'

const SECRET_KEY_PATTERN =
  /pass(word)?|secret|token|api[-_]?key|authorization|credential|private[-_]?key|env/i
const MASK = '***'
const TRUNCATE_MARKER = '…[truncated]'

function truncateString(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}${TRUNCATE_MARKER}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function sanitizeValue(value: unknown, maxLength: number): unknown {
  if (typeof value === 'string') {
    return truncateString(value, maxLength)
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, maxLength))
  }
  if (isRecord(value)) {
    const result: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      result[key] = SECRET_KEY_PATTERN.test(key) ? MASK : sanitizeValue(item, maxLength)
    }
    return result
  }
  return value
}

/**
 * Готовит аргументы инструмента к записи в лог: маскирует секретные ключи,
 * усекает длинные строки и скрывает содержимое команды `compose_exec`
 * на всех уровнях, кроме `debug`.
 */
export function sanitizeToolArgs(
  toolName: string,
  args: unknown,
  config: CoreConfig,
): Record<string, unknown> {
  const sanitized = sanitizeValue(args, config.logMaxStringLength)
  const record = isRecord(sanitized) ? sanitized : {}
  if (toolName === 'compose_exec' && getLogLevel() !== 'debug' && isRecord(args)) {
    const command = args.command
    if (Array.isArray(command)) {
      record.command = `[${command.length} args]`
    }
  }
  return record
}

function normalizeError(error: unknown): SerializedError {
  if (
    error !== null &&
    typeof error === 'object' &&
    'code' in error &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return error as SerializedError
  }
  return serializeError(error)
}

function extractSafeDetails(details: unknown): Record<string, unknown> | undefined {
  if (!isRecord(details)) {
    return undefined
  }
  const safe: Record<string, unknown> = {}
  if (typeof details.exitCode === 'number' || details.exitCode === null) {
    safe.exitCode = details.exitCode
  }
  if (typeof details.timeoutMs === 'number') {
    safe.timeoutMs = details.timeoutMs
  }
  return Object.keys(safe).length > 0 ? safe : undefined
}

export function logToolStart(toolName: string, args: unknown, config: CoreConfig): void {
  logInfo(`tool.${toolName} start`, sanitizeToolArgs(toolName, args, config))
}

export function logToolSuccess(
  toolName: string,
  durationMs: number,
  config: CoreConfig,
  command?: string[],
): void {
  logInfo(`tool.${toolName} success`, { durationMs })
  if (command !== undefined && getLogLevel() === 'debug') {
    logDebug(`tool.${toolName} command`, {
      command: sanitizeValue(command, config.logMaxStringLength),
    })
  }
}

export function logToolFailure(
  toolName: string,
  durationMs: number,
  error: unknown,
  config: CoreConfig,
): void {
  const serialized = normalizeError(error)
  const details: Record<string, unknown> = {
    code: serialized.code,
    message: truncateString(serialized.message, config.logMaxStringLength),
    durationMs,
  }
  const safeDetails = extractSafeDetails(serialized.details)
  if (safeDetails !== undefined) {
    details.details = safeDetails
  }
  logError(`tool.${toolName} error`, details)
}

export function logToolInvalidArguments(
  toolName: string,
  issues: readonly { path?: readonly PropertyKey[] }[],
  durationMs: number,
): void {
  logError(`tool.${toolName} error`, {
    code: 'INVALID_ARGUMENT',
    message: 'Аргументы инструмента не прошли валидацию',
    fields: issues.map((issue) => (issue.path ?? []).map(String).join('.')),
    durationMs,
  })
}
