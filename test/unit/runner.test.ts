import { describe, expect, it } from 'vitest'
import { DockerUnavailableError } from '../../src/core/errors.js'
import { SpawnProcessRunner } from '../../src/core/runner.js'

const runner = new SpawnProcessRunner()

function baseInput(script: string, timeoutMs = 5000, maxOutputBytes = 4096) {
  return {
    command: process.execPath,
    args: ['-e', script],
    cwd: process.cwd(),
    timeoutMs,
    maxOutputBytes,
  }
}

describe('SpawnProcessRunner', () => {
  it('собирает stdout, stderr и код возврата', async () => {
    const result = await runner.run(
      baseInput("process.stdout.write('out'); process.stderr.write('err')"),
    )

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toBe('out')
    expect(result.stderr).toBe('err')
    expect(result.timedOut).toBe(false)
    expect(result.truncated).toBe(false)
  })

  it('возвращает ненулевой код без исключения', async () => {
    const result = await runner.run(baseInput('process.exit(3)'))
    expect(result.exitCode).toBe(3)
  })

  it('усекает вывод по maxOutputBytes', async () => {
    const result = await runner.run(baseInput("process.stdout.write('abcdefghij')", 5000, 4))

    expect(result.stdout).toBe('abcd')
    expect(result.truncated).toBe(true)
  })

  it('помечает таймаут и завершает процесс', async () => {
    const startedAt = Date.now()
    const result = await runner.run(baseInput('setTimeout(() => {}, 10000)', 300))

    expect(result.timedOut).toBe(true)
    expect(Date.now() - startedAt).toBeLessThan(5000)
  })

  it('возвращает DOCKER_UNAVAILABLE для отсутствующей команды', async () => {
    await expect(
      runner.run({
        command: 'compose-mcp-command-that-does-not-exist',
        args: [],
        cwd: process.cwd(),
        timeoutMs: 1000,
        maxOutputBytes: 1024,
      }),
    ).rejects.toBeInstanceOf(DockerUnavailableError)
  })
})
