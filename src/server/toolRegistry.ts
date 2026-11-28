import { z } from 'zod'
import { build } from '../core/operations/build.js'
import { config } from '../core/operations/config.js'
import { down } from '../core/operations/down.js'
import { exec } from '../core/operations/exec.js'
import { listProjects } from '../core/operations/listProjects.js'
import { logs } from '../core/operations/logs.js'
import { ps } from '../core/operations/ps.js'
import { pull } from '../core/operations/pull.js'
import { restart } from '../core/operations/restart.js'
import { stop } from '../core/operations/stop.js'
import { up } from '../core/operations/up.js'
import type { CoreContext, OperationResult } from '../core/types.js'

export interface AnyToolDefinition {
  name: string
  description: string
  schema: z.ZodObject<z.ZodRawShape>
  handler: (args: unknown, ctx: CoreContext) => Promise<OperationResult<unknown>>
}

function defineTool<TSchema extends z.ZodObject<z.ZodRawShape>>(definition: {
  name: string
  description: string
  schema: TSchema
  handler: (args: z.infer<TSchema>, ctx: CoreContext) => Promise<OperationResult<unknown>>
}): AnyToolDefinition {
  return {
    name: definition.name,
    description: definition.description,
    schema: definition.schema,
    handler: (args, ctx) => definition.handler(args as z.infer<TSchema>, ctx),
  }
}

const projectSchema = z.string().min(1).describe('Имя проекта compose')
const servicesSchema = z.array(z.string().min(1)).optional().describe('Список сервисов')

export const toolDefinitions: AnyToolDefinition[] = [
  defineTool({
    name: 'compose_list_projects',
    description: 'Возвращает проекты compose, найденные в разрешённых каталогах',
    schema: z.object({}),
    handler: async (_args, ctx) => listProjects(ctx),
  }),
  defineTool({
    name: 'compose_ps',
    description: 'Показывает контейнеры проекта compose',
    schema: z.object({
      project: projectSchema,
      all: z.boolean().optional().describe('Показать остановленные контейнеры'),
    }),
    handler: async (args, ctx) => ps(args, ctx),
  }),
  defineTool({
    name: 'compose_config',
    description: 'Возвращает разрешённую конфигурацию проекта в JSON',
    schema: z.object({
      project: projectSchema,
      services: servicesSchema,
    }),
    handler: async (args, ctx) => config(args, ctx),
  }),
  defineTool({
    name: 'compose_up',
    description: 'Запускает сервисы проекта; по умолчанию в detach-режиме',
    schema: z.object({
      project: projectSchema,
      services: servicesSchema,
      detach: z.boolean().optional().describe('Запустить в фоне, по умолчанию true'),
      build: z.boolean().optional().describe('Пересобрать образы перед запуском'),
      removeOrphans: z.boolean().optional().describe('Удалить контейнеры осиротевших сервисов'),
    }),
    handler: async (args, ctx) => up(args, ctx),
  }),
  defineTool({
    name: 'compose_down',
    description:
      'Останавливает и удаляет контейнеры проекта; удаление томов и образов требует allowDestructive',
    schema: z.object({
      project: projectSchema,
      removeVolumes: z.boolean().optional().describe('Удалить тома, требует allowDestructive'),
      removeImages: z.boolean().optional().describe('Удалить образы, требует allowDestructive'),
    }),
    handler: async (args, ctx) => down(args, ctx),
  }),
  defineTool({
    name: 'compose_stop',
    description:
      'Останавливает сервисы проекта; removeContainers останавливает и удаляет контейнеры и требует allowDestructive',
    schema: z.object({
      project: projectSchema,
      services: servicesSchema,
      removeContainers: z
        .boolean()
        .optional()
        .describe(
          'Остановить и удалить контейнеры (docker compose rm --stop --force); требует allowDestructive и явный список services',
        ),
    }),
    handler: async (args, ctx) => stop(args, ctx),
  }),
  defineTool({
    name: 'compose_build',
    description: 'Собирает образы сервисов проекта',
    schema: z.object({
      project: projectSchema,
      services: servicesSchema,
      noCache: z.boolean().optional().describe('Собрать без кеша'),
    }),
    handler: async (args, ctx) => build(args, ctx),
  }),
  defineTool({
    name: 'compose_pull',
    description: 'Загружает образы сервисов проекта',
    schema: z.object({
      project: projectSchema,
      services: servicesSchema,
    }),
    handler: async (args, ctx) => pull(args, ctx),
  }),
  defineTool({
    name: 'compose_restart',
    description: 'Перезапускает сервисы проекта',
    schema: z.object({
      project: projectSchema,
      services: servicesSchema,
    }),
    handler: async (args, ctx) => restart(args, ctx),
  }),
  defineTool({
    name: 'compose_logs',
    description: 'Возвращает логи сервисов проекта без follow',
    schema: z.object({
      project: projectSchema,
      services: servicesSchema,
      tail: z.number().int().min(0).optional().describe('Количество строк с конца'),
      since: z.string().min(1).optional().describe('Время или длительность, например 10m'),
      timestamps: z.boolean().optional().describe('Добавить временные метки'),
    }),
    handler: async (args, ctx) => logs(args, ctx),
  }),
  defineTool({
    name: 'compose_exec',
    description:
      'Выполняет команду в контейнере сервиса без shell; требует allowExec',
    schema: z.object({
      project: projectSchema,
      service: z.string().min(1).describe('Имя сервиса'),
      command: z.array(z.string().min(1)).min(1).describe('Команда и аргументы'),
      workdir: z.string().min(1).optional().describe('Рабочий каталог внутри контейнера'),
    }),
    handler: async (args, ctx) => exec(args, ctx),
  }),
]
