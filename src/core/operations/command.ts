import { assertArgsSafe } from '../argGuard.js'
import { CommandFailedError, CommandTimeoutError } from '../errors.js'
import type { CoreContext, OperationResult, ResolvedProject } from '../types.js'
import { failure } from './result.js'

export interface CommandOperationData {
  project: string
  stdout: string
  stderr: string
  truncated: boolean
}

export async function runComposeCommand(
  project: ResolvedProject,
  args: string[],
  ctx: CoreContext,
  timeoutMs: number,
): Promise<OperationResult<CommandOperationData>> {
  const startedAt = Date.now()

  try {
    assertArgsSafe(args)

    const result = await ctx.runner.run({
      command: ctx.config.dockerBinary,
      args,
      cwd: project.directory,
      timeoutMs,
      maxOutputBytes: ctx.config.maxOutputBytes,
    })

    const meta = {
      durationMs: Date.now() - startedAt,
      command: [ctx.config.dockerBinary, ...args],
    }

    if (result.timedOut) {
      throw new CommandTimeoutError(`docker compose не завершился за ${timeoutMs} мс`, {
        timeoutMs,
        args,
      })
    }

    if (result.exitCode !== 0) {
      throw new CommandFailedError(
        `docker compose завершился с кодом ${String(result.exitCode)}`,
        { exitCode: result.exitCode, stderr: result.stderr, args },
      )
    }

    return {
      ok: true,
      data: {
        project: project.name,
        stdout: result.stdout,
        stderr: result.stderr,
        truncated: result.truncated,
      },
      meta,
    }
  } catch (error) {
    return failure<CommandOperationData>(error, startedAt)
  }
}
