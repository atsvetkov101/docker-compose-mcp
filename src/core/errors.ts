export type ErrorCode =
  | 'PATH_NOT_ALLOWED'
  | 'PROJECT_NOT_FOUND'
  | 'COMPOSE_FILE_NOT_FOUND'
  | 'GUARD_VIOLATION'
  | 'INVALID_ARGUMENT'
  | 'COMMAND_FAILED'
  | 'COMMAND_TIMEOUT'
  | 'DOCKER_UNAVAILABLE'
  | 'EXEC_DISABLED'
  | 'DESTRUCTIVE_DISABLED'
  | 'CONFIG_INVALID'

export interface SerializedError {
  code: ErrorCode
  message: string
  details?: unknown
}

export class ComposeMcpError extends Error {
  readonly code: ErrorCode
  readonly details: unknown

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message)
    this.name = 'ComposeMcpError'
    this.code = code
    this.details = details
  }
}

export class PathNotAllowedError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('PATH_NOT_ALLOWED', message, details)
    this.name = 'PathNotAllowedError'
  }
}

export class ProjectNotFoundError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('PROJECT_NOT_FOUND', message, details)
    this.name = 'ProjectNotFoundError'
  }
}

export class ComposeFileNotFoundError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('COMPOSE_FILE_NOT_FOUND', message, details)
    this.name = 'ComposeFileNotFoundError'
  }
}

export class GuardViolationError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('GUARD_VIOLATION', message, details)
    this.name = 'GuardViolationError'
  }
}

export class CommandFailedError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('COMMAND_FAILED', message, details)
    this.name = 'CommandFailedError'
  }
}

export class CommandTimeoutError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('COMMAND_TIMEOUT', message, details)
    this.name = 'CommandTimeoutError'
  }
}

export class DockerUnavailableError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('DOCKER_UNAVAILABLE', message, details)
    this.name = 'DockerUnavailableError'
  }
}

export class ExecDisabledError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('EXEC_DISABLED', message, details)
    this.name = 'ExecDisabledError'
  }
}

export class DestructiveDisabledError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('DESTRUCTIVE_DISABLED', message, details)
    this.name = 'DestructiveDisabledError'
  }
}

export class ConfigError extends ComposeMcpError {
  constructor(message: string, details?: unknown) {
    super('CONFIG_INVALID', message, details)
    this.name = 'ConfigError'
  }
}

export function isComposeMcpError(error: unknown): error is ComposeMcpError {
  return error instanceof ComposeMcpError
}

export function serializeError(error: unknown): SerializedError {
  if (isComposeMcpError(error)) {
    const serialized: SerializedError = {
      code: error.code,
      message: error.message,
    }
    if (error.details !== undefined) {
      serialized.details = error.details
    }
    return serialized
  }
  if (error instanceof Error) {
    return { code: 'COMMAND_FAILED', message: error.message }
  }
  return { code: 'COMMAND_FAILED', message: String(error) }
}
