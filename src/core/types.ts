import type { SerializedError } from './errors.js'

export interface CommandInput {
  command: string
  args: string[]
  cwd: string
  timeoutMs: number
  maxOutputBytes: number
  signal?: AbortSignal
}

export interface CommandResult {
  exitCode: number | null
  stdout: string
  stderr: string
  durationMs: number
  truncated: boolean
  timedOut: boolean
}

export interface ProcessRunner {
  run(input: CommandInput): Promise<CommandResult>
}

export type LogLevel = 'off' | 'error' | 'info' | 'debug'

export interface CoreConfig {
  allowedRoots: string[]
  projects: Record<string, string>
  shortTimeoutMs: number
  defaultTimeoutMs: number
  longTimeoutMs: number
  maxOutputBytes: number
  allowExec: boolean
  allowDestructive: boolean
  dockerBinary: string
  composeFileNames: string[]
  scanDepth: number
  logsDefaultTail: number
  logsMaxTail: number
  logLevel: LogLevel
  logMaxStringLength: number
}

export interface ResolvedProject {
  name: string
  directory: string
  composeFile: string
}

export interface OperationMeta {
  durationMs: number
  command?: string[]
}

export type OperationResult<T> =
  | { ok: true; data: T; meta: OperationMeta }
  | { ok: false; error: SerializedError; meta: OperationMeta }

export interface CoreContext {
  config: CoreConfig
  runner: ProcessRunner
}
