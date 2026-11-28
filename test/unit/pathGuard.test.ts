import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PathNotAllowedError } from '../../src/core/errors.js'
import { assertPathAllowed, isPathInside } from '../../src/core/pathGuard.js'

let base: string
let allowed: string
let outside: string

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'compose-mcp-path-'))
  allowed = join(base, 'allowed')
  outside = join(base, 'outside')
  mkdirSync(allowed, { recursive: true })
  mkdirSync(outside, { recursive: true })
})

afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

describe('isPathInside', () => {
  it('считает сам корень вложенным', () => {
    expect(isPathInside(allowed, allowed)).toBe(true)
  })

  it('считает дочерний каталог вложенным', () => {
    expect(isPathInside(join(allowed, 'project'), allowed)).toBe(true)
  })

  it('не считает соседний каталог вложенным', () => {
    expect(isPathInside(outside, allowed)).toBe(false)
  })

  it('не путает каталог с общим префиксом', () => {
    expect(isPathInside(`${allowed}-sibling`, allowed)).toBe(false)
  })
})

describe('assertPathAllowed', () => {
  it('пропускает путь внутри разрешённого корня', () => {
    const project = join(allowed, 'project')
    mkdirSync(project)
    expect(assertPathAllowed(project, [allowed])).toBe(project)
  })

  it('отклоняет путь вне разрешённого корня', () => {
    expect(() => assertPathAllowed(outside, [allowed])).toThrow(PathNotAllowedError)
  })

  it('отклоняет выход через ..', () => {
    const escape = join(allowed, '..', 'outside')
    expect(() => assertPathAllowed(escape, [allowed])).toThrow(PathNotAllowedError)
  })

  it('отклоняет относительный путь, ведущий за корень', () => {
    expect(() => assertPathAllowed('../outside', [allowed], allowed)).toThrow(PathNotAllowedError)
  })

  it('отклоняет симлинк, ведущий за пределы корня', (ctx) => {
    const link = join(allowed, 'escape')
    try {
      symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir')
    } catch {
      ctx.skip()
      return
    }
    expect(() => assertPathAllowed(link, [allowed])).toThrow(PathNotAllowedError)
  })

  it.skipIf(process.platform !== 'win32')('не зависит от регистра пути в Windows', () => {
    const project = join(allowed, 'Project')
    mkdirSync(project)
    expect(() => assertPathAllowed(project.toUpperCase(), [allowed])).not.toThrow()
  })

  it('отклоняет пустой путь', () => {
    expect(() => assertPathAllowed('   ', [allowed])).toThrow(PathNotAllowedError)
  })

  it('отклоняет пустой список allowedRoots', () => {
    expect(() => assertPathAllowed(allowed, [])).toThrow(PathNotAllowedError)
  })
})
