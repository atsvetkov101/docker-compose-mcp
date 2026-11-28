import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  assertServicesExist,
  listServiceNames,
  readComposeFile,
} from '../../src/core/composeFile.js'
import { CommandFailedError, GuardViolationError, PathNotAllowedError } from '../../src/core/errors.js'
import type { CoreConfig, ResolvedProject } from '../../src/core/types.js'

let base: string
let allowed: string
let projectDir: string
let project: ResolvedProject

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'compose-mcp-file-'))
  allowed = join(base, 'allowed')
  projectDir = join(allowed, 'demo')
  mkdirSync(projectDir, { recursive: true })
  writeFileSync(
    join(projectDir, 'compose.yaml'),
    'services:\n  web:\n    image: alpine:3.20\n  db:\n    image: alpine:3.20\n',
  )
  project = {
    name: 'demo',
    directory: projectDir,
    composeFile: join(projectDir, 'compose.yaml'),
  }
})

afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

function createConfig(overrides: Partial<CoreConfig> = {}): CoreConfig {
  return {
    allowedRoots: [allowed],
    projects: { demo: projectDir },
    shortTimeoutMs: 1000,
    defaultTimeoutMs: 2000,
    longTimeoutMs: 3000,
    maxOutputBytes: 4096,
    allowExec: false,
    allowDestructive: false,
    dockerBinary: 'docker',
    composeFileNames: ['compose.yaml'],
    scanDepth: 1,
    logsDefaultTail: 200,
    logsMaxTail: 5000,
    logLevel: 'info',
    logMaxStringLength: 512,
    ...overrides,
  }
}

describe('readComposeFile', () => {
  it('читает и разбирает YAML', () => {
    const content = readComposeFile(project, createConfig())
    expect(content.path).toBe(join(projectDir, 'compose.yaml'))
    expect(content.text).toContain('services:')
    expect(content.parsed).toHaveProperty('services')
  })

  it('отклоняет файл вне allowedRoots', () => {
    const outsideDir = join(base, 'outside')
    mkdirSync(outsideDir)
    const outsideFile = join(outsideDir, 'compose.yaml')
    writeFileSync(outsideFile, 'services: {}\n')

    expect(() =>
      readComposeFile({ ...project, composeFile: outsideFile }, createConfig()),
    ).toThrow(PathNotAllowedError)
  })

  it('отклоняет некорректный YAML', () => {
    writeFileSync(join(projectDir, 'compose.yaml'), 'services: [\n')
    expect(() => readComposeFile(project, createConfig())).toThrow(CommandFailedError)
  })
})

describe('listServiceNames', () => {
  it('возвращает имена сервисов', () => {
    expect(listServiceNames(project, createConfig())).toEqual(['web', 'db'])
  })

  it('возвращает пустой список при include', () => {
    writeFileSync(join(projectDir, 'compose.yaml'), 'include:\n  - other.yaml\n')
    expect(listServiceNames(project, createConfig())).toEqual([])
  })
})

describe('assertServicesExist', () => {
  it('пропускает существующие сервисы', () => {
    expect(() => assertServicesExist(project, ['web'], createConfig())).not.toThrow()
  })

  it('отклоняет отсутствующий сервис', () => {
    expect(() => assertServicesExist(project, ['missing'], createConfig())).toThrow(
      GuardViolationError,
    )
  })
})
