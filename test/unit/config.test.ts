import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_COMPOSE_FILE_NAMES, loadConfig } from '../../src/core/config.js'
import { ConfigError } from '../../src/core/errors.js'

let cwd: string

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'compose-mcp-config-'))
})

afterEach(() => {
  rmSync(cwd, { recursive: true, force: true })
})

describe('loadConfig', () => {
  it('возвращает значения по умолчанию', () => {
    const config = loadConfig({}, cwd)

    expect(config.allowedRoots).toEqual([resolve(cwd)])
    expect(config.projects).toEqual({})
    expect(config.shortTimeoutMs).toBe(30_000)
    expect(config.defaultTimeoutMs).toBe(120_000)
    expect(config.longTimeoutMs).toBe(900_000)
    expect(config.maxOutputBytes).toBe(1_048_576)
    expect(config.logsDefaultTail).toBe(200)
    expect(config.logsMaxTail).toBe(5000)
    expect(config.allowExec).toBe(false)
    expect(config.allowDestructive).toBe(false)
    expect(config.dockerBinary).toBe('docker')
    expect(config.composeFileNames).toEqual([...DEFAULT_COMPOSE_FILE_NAMES])
    expect(config.scanDepth).toBe(2)
    expect(config.logLevel).toBe('info')
    expect(config.logMaxStringLength).toBe(512)
  })

  it('разбирает уровень логирования', () => {
    expect(loadConfig({ COMPOSE_MCP_LOG_LEVEL: 'DEBUG' }, cwd).logLevel).toBe('debug')
    expect(loadConfig({ COMPOSE_MCP_LOG_LEVEL: 'off' }, cwd).logLevel).toBe('off')
  })

  it('отклоняет некорректный уровень логирования', () => {
    expect(() => loadConfig({ COMPOSE_MCP_LOG_LEVEL: 'verbose' }, cwd)).toThrow(ConfigError)
  })

  it('разбирает максимальную длину строки лога', () => {
    expect(loadConfig({ COMPOSE_MCP_LOG_MAX_STRING_LENGTH: '128' }, cwd).logMaxStringLength).toBe(
      128,
    )
    expect(() => loadConfig({ COMPOSE_MCP_LOG_MAX_STRING_LENGTH: '0' }, cwd)).toThrow(ConfigError)
  })

  it('разбирает allowedRoots через точку с запятой', () => {
    const config = loadConfig({ COMPOSE_MCP_ALLOWED_ROOTS: 'one; two ' }, cwd)
    expect(config.allowedRoots).toEqual([resolve(cwd, 'one'), resolve(cwd, 'two')])
  })

  it('разбирает проекты из JSON', () => {
    const config = loadConfig(
      { COMPOSE_MCP_PROJECTS: JSON.stringify({ demo: 'apps/demo' }) },
      cwd,
    )
    expect(config.projects).toEqual({ demo: resolve(cwd, 'apps/demo') })
  })

  it('разбирает булевы переменные', () => {
    const config = loadConfig(
      { COMPOSE_MCP_ALLOW_EXEC: 'yes', COMPOSE_MCP_ALLOW_DESTRUCTIVE: '1' },
      cwd,
    )
    expect(config.allowExec).toBe(true)
    expect(config.allowDestructive).toBe(true)
  })

  it('отклоняет некорректное булево значение', () => {
    expect(() => loadConfig({ COMPOSE_MCP_ALLOW_EXEC: 'maybe' }, cwd)).toThrow(ConfigError)
  })

  it('отклоняет некорректный JSON проектов', () => {
    expect(() => loadConfig({ COMPOSE_MCP_PROJECTS: '{' }, cwd)).toThrow(ConfigError)
  })

  it('отклоняет нечисловой таймаут', () => {
    expect(() => loadConfig({ COMPOSE_MCP_TIMEOUT_MS: 'soon' }, cwd)).toThrow(ConfigError)
  })

  it('отклоняет default tail больше максимального', () => {
    expect(() =>
      loadConfig(
        { COMPOSE_MCP_LOGS_DEFAULT_TAIL: '100', COMPOSE_MCP_LOGS_MAX_TAIL: '10' },
        cwd,
      ),
    ).toThrow(ConfigError)
  })

  it('читает JSON-конфиг и применяет env поверх файла', () => {
    const configPath = join(cwd, 'config.json')
    writeFileSync(
      configPath,
      JSON.stringify({
        allowedRoots: ['projects'],
        defaultTimeoutMs: 5000,
        dockerBinary: 'docker-custom',
        scanDepth: 1,
      }),
    )

    const config = loadConfig(
      { COMPOSE_MCP_CONFIG: configPath, COMPOSE_MCP_TIMEOUT_MS: '7000' },
      cwd,
    )

    expect(config.allowedRoots).toEqual([resolve(cwd, 'projects')])
    expect(config.defaultTimeoutMs).toBe(7000)
    expect(config.dockerBinary).toBe('docker-custom')
    expect(config.scanDepth).toBe(1)
  })

  it('отклоняет неизвестные поля в JSON-конфиге', () => {
    const configPath = join(cwd, 'config.json')
    writeFileSync(configPath, JSON.stringify({ unknown: true }))
    expect(() => loadConfig({ COMPOSE_MCP_CONFIG: configPath }, cwd)).toThrow(ConfigError)
  })

  it('отклоняет отсутствующий JSON-конфиг', () => {
    expect(() => loadConfig({ COMPOSE_MCP_CONFIG: join(cwd, 'missing.json') }, cwd)).toThrow(
      ConfigError,
    )
  })
})
