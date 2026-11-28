import type { LogLevel } from './types.js'

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  off: 0,
  error: 1,
  info: 2,
  debug: 3,
}

let currentLevel: LogLevel = 'info'

export function configureLogger(level: LogLevel): void {
  currentLevel = level
}

export function getLogLevel(): LogLevel {
  return currentLevel
}

function isEnabled(level: Exclude<LogLevel, 'off'>): boolean {
  return LEVEL_PRIORITY[currentLevel] >= LEVEL_PRIORITY[level]
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function write(level: Exclude<LogLevel, 'off'>, message: string, details?: unknown): void {
  if (!isEnabled(level)) {
    return
  }
  const suffix = details === undefined ? '' : ` ${safeStringify(details)}`
  process.stderr.write(`[${level}] ${message}${suffix}\n`)
}

export function logDebug(message: string, details?: unknown): void {
  write('debug', message, details)
}

export function logInfo(message: string, details?: unknown): void {
  write('info', message, details)
}

export function logError(message: string, details?: unknown): void {
  write('error', message, details)
}
