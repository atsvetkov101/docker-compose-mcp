import { describe, expect, it } from 'vitest'
import {
  assertArgsSafe,
  assertContainerWorkdir,
  assertServiceList,
  assertSince,
  assertValidIdentifier,
} from '../../src/core/argGuard.js'
import { GuardViolationError } from '../../src/core/errors.js'

describe('assertValidIdentifier', () => {
  it.each(['web', 'db-1', 'app.main', 'a_b', '0service'])('принимает корректное имя %s', (name) => {
    expect(assertValidIdentifier(name, 'service')).toBe(name)
  })

  it.each(['', '-web', 'web;rm', 'web db', '../web', 'web/root', 'web$'])(
    'отклоняет некорректное имя %s',
    (name) => {
      expect(() => assertValidIdentifier(name, 'service')).toThrow(GuardViolationError)
    },
  )
})

describe('assertArgsSafe', () => {
  it('пропускает обычные аргументы compose', () => {
    expect(() => assertArgsSafe(['compose', 'ps', '--format', 'json', '--all'])).not.toThrow()
  })

  it.each([
    ['--privileged'],
    ['--pid=host'],
    ['--userns=host'],
    ['--ipc=host'],
    ['--volume=/:/host'],
    ['--mount=type=bind,source=/,target=/host'],
    ['--device=/dev/sda'],
    ['--user', 'root'],
    ['--user=root'],
  ])('блокирует опасный аргумент %j', (...args) => {
    expect(() => assertArgsSafe(args)).toThrow(GuardViolationError)
  })
})

describe('assertServiceList', () => {
  it('пропускает undefined и корректные имена', () => {
    expect(() => assertServiceList(undefined)).not.toThrow()
    expect(() => assertServiceList(['web', 'db-1'])).not.toThrow()
  })

  it('отклоняет некорректное имя в списке', () => {
    expect(() => assertServiceList(['web', 'bad name'])).toThrow(GuardViolationError)
  })
})

describe('assertContainerWorkdir', () => {
  it.each(['/app', '/app/sub', '/'])('принимает абсолютный путь %s', (workdir) => {
    expect(assertContainerWorkdir(workdir)).toBe(workdir)
  })

  it.each(['app', '/app/../etc', '/app/./sub', '/app;rm', '/app/$(id)'])(
    'отклоняет недопустимый workdir %s',
    (workdir) => {
      expect(() => assertContainerWorkdir(workdir)).toThrow(GuardViolationError)
    },
  )
})

describe('assertSince', () => {
  it.each(['10m', '1h30m', '2024-01-01', '2024-01-01T10:00:00Z'])(
    'принимает значение %s',
    (value) => {
      expect(assertSince(value)).toBe(value)
    },
  )

  it.each(['10x', '10m 20s', '$(id)', '2024-13-01'])('отклоняет значение %s', (value) => {
    expect(() => assertSince(value)).toThrow(GuardViolationError)
  })
})
