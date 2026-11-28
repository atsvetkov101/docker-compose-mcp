import { GuardViolationError } from './errors.js'

const IDENTIFIER_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/

const FORBIDDEN_FLAGS = new Set([
  '--privileged',
  '--pid=host',
  '--userns=host',
  '--ipc=host',
  '--user=root',
  '--user=0',
])

const FORBIDDEN_PREFIXES = [
  '--privileged=',
  '--volume=',
  '--mount=',
  '--device=',
  '--pid=host',
  '--userns=host',
  '--ipc=host',
]

export function assertValidIdentifier(value: string, kind: 'project' | 'service'): string {
  if (typeof value !== 'string' || !IDENTIFIER_PATTERN.test(value)) {
    throw new GuardViolationError(`Недопустимое имя ${kind}: ${JSON.stringify(value)}`, {
      kind,
      value,
    })
  }
  return value
}

export function assertServiceList(services: readonly string[] | undefined): void {
  if (services === undefined) {
    return
  }
  for (const service of services) {
    assertValidIdentifier(service, 'service')
  }
}

const WORKDIR_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/

export function assertContainerWorkdir(workdir: string): string {
  if (!workdir.startsWith('/')) {
    throw new GuardViolationError('workdir должен быть абсолютным путём внутри контейнера', {
      workdir,
    })
  }

  const segments = workdir.split('/').filter((segment) => segment !== '')
  for (const segment of segments) {
    if (segment === '.' || segment === '..' || !WORKDIR_SEGMENT_PATTERN.test(segment)) {
      throw new GuardViolationError(`Недопустимый сегмент workdir: ${segment}`, { workdir })
    }
  }
  return workdir
}

const SINCE_DURATION_PATTERN = /^(?:[0-9]{1,6}[smhd])+$/
const SINCE_DATE_PATTERN =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}(?:T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?Z?)?$/

export function assertSince(value: string): string {
  const isDuration = SINCE_DURATION_PATTERN.test(value)
  const isDate = SINCE_DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(value))
  if (!isDuration && !isDate) {
    throw new GuardViolationError(`Недопустимое значение since: ${JSON.stringify(value)}`, {
      value,
    })
  }
  return value
}

export function assertArgsSafe(args: readonly string[]): void {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === undefined) {
      continue
    }

    if (FORBIDDEN_FLAGS.has(arg)) {
      throw new GuardViolationError(`Запрещённый аргумент: ${arg}`, { arg })
    }

    const forbiddenPrefix = FORBIDDEN_PREFIXES.find((prefix) => arg.startsWith(prefix))
    if (forbiddenPrefix !== undefined) {
      throw new GuardViolationError(`Запрещённый аргумент: ${arg}`, { arg })
    }

    if (arg === '--user') {
      const next = args[index + 1]
      if (next === 'root' || next === '0') {
        throw new GuardViolationError('Запуск от root запрещён', { arg, value: next })
      }
    }
  }
}
