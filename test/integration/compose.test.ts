import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadConfig } from '../../src/core/config.js'
import { configForProject } from '../../src/core/operations/config.js'
import { downForProject } from '../../src/core/operations/down.js'
import { execForProject } from '../../src/core/operations/exec.js'
import { logsForProject } from '../../src/core/operations/logs.js'
import { psForProject } from '../../src/core/operations/ps.js'
import { restartForProject } from '../../src/core/operations/restart.js'
import { upForProject } from '../../src/core/operations/up.js'
import { resolveProjectByDirectory } from '../../src/core/projectResolver.js'
import { SpawnProcessRunner } from '../../src/core/runner.js'
import type { CoreContext } from '../../src/core/types.js'

const enabled = process.env.DOCKER_TESTS === '1'
const fixtureDirectory = resolve(process.cwd(), 'test/fixtures/compose')

describe.skipIf(!enabled)('интеграция с docker compose', () => {
  const config = loadConfig(
    {
      COMPOSE_MCP_ALLOWED_ROOTS: fixtureDirectory,
      COMPOSE_MCP_ALLOW_EXEC: 'true',
      COMPOSE_MCP_ALLOW_DESTRUCTIVE: 'true',
      COMPOSE_MCP_TIMEOUT_MS: '120000',
      COMPOSE_MCP_LONG_TIMEOUT_MS: '300000',
    },
    process.cwd(),
  )

  const ctx: CoreContext = {
    config,
    runner: new SpawnProcessRunner(),
  }

  const project = resolveProjectByDirectory(fixtureDirectory, config)

  beforeAll(async () => {
    const result = await upForProject(project, {}, ctx)
    expect(result.ok).toBe(true)
  }, 300_000)

  afterAll(async () => {
    await downForProject(project, {}, ctx)
  }, 120_000)

  it('config возвращает сервисы проекта', async () => {
    const result = await configForProject(project, {}, ctx)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('ожидался успешный config')
    }
    expect(result.data.config).toHaveProperty('services')
  })

  it('ps показывает запущенный контейнер', async () => {
    const result = await psForProject(project, { all: true }, ctx)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('ожидался успешный ps')
    }
    expect(result.data.entries.length).toBeGreaterThan(0)
    expect(result.data.entries[0]?.State).toBe('running')
  })

  it('logs возвращает результат без ошибки', async () => {
    const result = await logsForProject(project, { tail: 10 }, ctx)
    expect(result.ok).toBe(true)
  })

  it('restart перезапускает сервис', async () => {
    const result = await restartForProject(project, {}, ctx)
    expect(result.ok).toBe(true)
  })

  it('exec выполняет команду в контейнере', async () => {
    const result = await execForProject(
      project,
      { service: 'sleeper', command: ['echo', 'integration-ok'] },
      ctx,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('ожидался успешный exec')
    }
    expect(result.data.stdout).toContain('integration-ok')
  })
})
