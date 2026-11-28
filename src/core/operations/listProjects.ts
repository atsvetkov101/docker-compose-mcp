import { scanForProjects } from '../projectResolver.js'
import type { CoreContext, OperationResult } from '../types.js'
import { failure } from './result.js'

export interface ProjectInfo {
  name: string
  directory: string
  composeFile: string
}

export interface ListProjectsData {
  projects: ProjectInfo[]
}

export async function listProjects(
  ctx: CoreContext,
): Promise<OperationResult<ListProjectsData>> {
  const startedAt = Date.now()

  try {
    const projects = scanForProjects(ctx.config).map((project) => ({
      name: project.name,
      directory: project.directory,
      composeFile: project.composeFile,
    }))
    return {
      ok: true,
      data: { projects },
      meta: { durationMs: Date.now() - startedAt },
    }
  } catch (error) {
    return failure<ListProjectsData>(error, startedAt)
  }
}
