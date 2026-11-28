import { spawn } from 'node:child_process'
import { CommandFailedError, DockerUnavailableError } from './errors.js'
import type { CommandInput, CommandResult, ProcessRunner } from './types.js'

function killProcessTree(pid: number | undefined): void {
  if (pid === undefined) {
    return
  }

  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
      shell: false,
      windowsHide: true,
      stdio: 'ignore',
    })
    return
  }

  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Процесс уже завершился.
    }
  }
}

export class SpawnProcessRunner implements ProcessRunner {
  run(input: CommandInput): Promise<CommandResult> {
    const startedAt = Date.now()

    return new Promise<CommandResult>((resolvePromise, rejectPromise) => {
      let child: ReturnType<typeof spawn>
      try {
        child = spawn(input.command, input.args, {
          cwd: input.cwd,
          shell: false,
          windowsHide: true,
          detached: process.platform !== 'win32',
          env: process.env,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      } catch (error) {
        rejectPromise(
          new DockerUnavailableError(`Не удалось запустить команду: ${input.command}`, {
            cause: error instanceof Error ? error.message : String(error),
          }),
        )
        return
      }

      let stdout = ''
      let stderr = ''
      let stdoutBytes = 0
      let stderrBytes = 0
      let truncated = false
      let timedOut = false
      let settled = false
      let timer: NodeJS.Timeout | undefined

      const cleanup = (): void => {
        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }
        input.signal?.removeEventListener('abort', onAbort)
      }

      const finish = (result: CommandResult): void => {
        if (settled) {
          return
        }
        settled = true
        cleanup()
        resolvePromise(result)
      }

      const fail = (error: Error): void => {
        if (settled) {
          return
        }
        settled = true
        cleanup()
        rejectPromise(error)
      }

      const append = (target: 'stdout' | 'stderr', chunk: Buffer): void => {
        const used = target === 'stdout' ? stdoutBytes : stderrBytes
        const remaining = input.maxOutputBytes - used
        if (remaining <= 0) {
          truncated = true
          return
        }
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk
        if (chunk.length > remaining) {
          truncated = true
        }
        const text = slice.toString('utf8')
        if (target === 'stdout') {
          stdout += text
          stdoutBytes += slice.length
        } else {
          stderr += text
          stderrBytes += slice.length
        }
      }

      child.stdout?.on('data', (chunk: Buffer | string) => {
        append('stdout', Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      })

      child.stderr?.on('data', (chunk: Buffer | string) => {
        append('stderr', Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      })

      const onAbort = (): void => {
        killProcessTree(child.pid)
      }

      if (input.signal !== undefined) {
        if (input.signal.aborted) {
          onAbort()
        } else {
          input.signal.addEventListener('abort', onAbort, { once: true })
        }
      }

      timer = setTimeout(() => {
        timedOut = true
        killProcessTree(child.pid)
      }, input.timeoutMs)

      child.on('error', (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') {
          fail(
            new DockerUnavailableError(`Команда не найдена: ${input.command}`, {
              command: input.command,
            }),
          )
          return
        }
        fail(
          new CommandFailedError(`Не удалось запустить команду: ${input.command}`, {
            cause: error.message,
          }),
        )
      })

      child.on('close', (code: number | null) => {
        finish({
          exitCode: code,
          stdout,
          stderr,
          durationMs: Date.now() - startedAt,
          truncated,
          timedOut,
        })
      })
    })
  }
}
