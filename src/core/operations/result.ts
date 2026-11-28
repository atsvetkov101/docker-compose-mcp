import { serializeError } from '../errors.js'
import type { OperationResult } from '../types.js'

export function failure<T>(error: unknown, startedAt: number): OperationResult<T> {
  return {
    ok: false,
    error: serializeError(error),
    meta: { durationMs: Date.now() - startedAt },
  }
}
