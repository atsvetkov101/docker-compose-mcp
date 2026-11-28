function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function write(level: 'info' | 'error', message: string, details?: unknown): void {
  const suffix = details === undefined ? '' : ` ${safeStringify(details)}`
  process.stderr.write(`[${level}] ${message}${suffix}\n`)
}

export function logInfo(message: string, details?: unknown): void {
  write('info', message, details)
}

export function logError(message: string, details?: unknown): void {
  write('error', message, details)
}
