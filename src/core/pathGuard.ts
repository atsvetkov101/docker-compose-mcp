import { realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { PathNotAllowedError } from './errors.js'

function normalizeForCompare(value: string): string {
  const resolved = resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function resolveRealPath(value: string): string {
  try {
    return realpathSync.native(value)
  } catch {
    return resolve(value)
  }
}

export function isPathInside(child: string, parent: string): boolean {
  const childNormalized = normalizeForCompare(child)
  const parentNormalized = normalizeForCompare(parent)
  const relation = relative(parentNormalized, childNormalized)
  return relation === '' || (!relation.startsWith('..') && !isAbsolute(relation))
}

export function assertPathAllowed(
  candidate: string,
  allowedRoots: readonly string[],
  baseDir: string = process.cwd(),
): string {
  if (typeof candidate !== 'string' || candidate.trim() === '') {
    throw new PathNotAllowedError('Путь не задан или пуст')
  }

  const absolute = isAbsolute(candidate) ? candidate : resolve(baseDir, candidate)
  const realCandidate = resolveRealPath(absolute)
  const realRoots = allowedRoots.map((root) =>
    resolveRealPath(isAbsolute(root) ? root : resolve(baseDir, root)),
  )

  if (realRoots.length === 0) {
    throw new PathNotAllowedError('Список allowedRoots пуст', { candidate: absolute })
  }

  const matchedRoot = realRoots.find((root) => isPathInside(realCandidate, root))
  if (matchedRoot === undefined) {
    throw new PathNotAllowedError(`Путь вне разрешённых каталогов: ${candidate}`, {
      candidate: realCandidate,
      allowedRoots: realRoots,
    })
  }

  return realCandidate
}
