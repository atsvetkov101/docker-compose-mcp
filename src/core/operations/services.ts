import { assertServiceList } from '../argGuard.js'
import { assertServicesExist } from '../composeFile.js'
import type { CoreConfig, ResolvedProject } from '../types.js'

export function validateServices(
  project: ResolvedProject,
  services: readonly string[] | undefined,
  config: CoreConfig,
): void {
  assertServiceList(services)
  if (services !== undefined && services.length > 0) {
    assertServicesExist(project, services, config)
  }
}
