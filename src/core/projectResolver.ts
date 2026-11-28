import { readdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { assertValidIdentifier } from './argGuard.js'
import { ComposeFileNotFoundError, ProjectNotFoundError } from './errors.js'
import { assertPathAllowed } from './pathGuard.js'
import type { CoreConfig, ResolvedProject } from './types.js'

export function findComposeFile(directory: string, names: readonly string[]): string | null {
  for (const name of names) {
    const candidate = join(directory, name)
    try {
      if (statSync(candidate).isFile()) {
        return candidate
      }
    } catch {
      // Файл отсутствует или недоступен — проверяем следующий кандидат.
    }
  }
  return null
}

function createProject(directory: string, config: CoreConfig): ResolvedProject | null {
  const composeFile = findComposeFile(directory, config.composeFileNames)
  if (composeFile === null) {
    return null
  }
  return { name: basename(directory), directory, composeFile }
}

export function scanForProjects(config: CoreConfig): ResolvedProject[] {
  const results: ResolvedProject[] = []
  const visited = new Set<string>()

  const walk = (directory: string, depth: number): void => {
    let realDirectory: string
    try {
      realDirectory = assertPathAllowed(directory, config.allowedRoots)
    } catch {
      return
    }

    const key = process.platform === 'win32' ? realDirectory.toLowerCase() : realDirectory
    if (visited.has(key)) {
      return
    }
    visited.add(key)

    const project = createProject(realDirectory, config)
    if (project !== null) {
      results.push(project)
    }

    if (depth >= config.scanDepth) {
      return
    }

    let entries
    try {
      entries = readdirSync(realDirectory, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue
      }
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
        continue
      }
      walk(join(realDirectory, entry.name), depth + 1)
    }
  }

  for (const root of config.allowedRoots) {
    walk(root, 0)
  }

  return results
}

export function resolveProject(name: string, config: CoreConfig): ResolvedProject {
  assertValidIdentifier(name, 'project')

  const declared = config.projects[name]
  if (declared !== undefined) {
    const directory = assertPathAllowed(declared, config.allowedRoots)
    const project = createProject(directory, config)
    if (project === null) {
      throw new ComposeFileNotFoundError(`В каталоге проекта нет compose-файла: ${directory}`, {
        directory,
        candidates: config.composeFileNames,
      })
    }
    return project
  }

  const matches = scanForProjects(config).filter((project) => project.name === name)
  if (matches.length === 0) {
    throw new ProjectNotFoundError(`Проект не найден: ${name}`, {
      name,
      allowedRoots: config.allowedRoots,
    })
  }

  if (matches.length > 1) {
    throw new ProjectNotFoundError(`Найдено несколько проектов с именем: ${name}`, {
      name,
      directories: matches.map((project) => project.directory),
    })
  }

  const project = matches[0]
  if (project === undefined) {
    throw new ProjectNotFoundError(`Проект не найден: ${name}`, { name })
  }
  return project
}

export function resolveProjectByDirectory(directory: string, config: CoreConfig): ResolvedProject {
  const realDirectory = assertPathAllowed(directory, config.allowedRoots)
  const project = createProject(realDirectory, config)
  if (project === null) {
    throw new ComposeFileNotFoundError(`В каталоге нет compose-файла: ${realDirectory}`, {
      directory: realDirectory,
      candidates: config.composeFileNames,
    })
  }
  return project
}
