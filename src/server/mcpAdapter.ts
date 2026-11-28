import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { readComposeFile } from '../core/composeFile.js'
import { serializeError } from '../core/errors.js'
import { configureLogger } from '../core/logger.js'
import { configForProject } from '../core/operations/config.js'
import { resolveProject, scanForProjects } from '../core/projectResolver.js'
import type { CoreContext } from '../core/types.js'
import {
  logToolFailure,
  logToolInvalidArguments,
  logToolStart,
  logToolSuccess,
} from './toolLogging.js'
import { toolDefinitions } from './toolRegistry.js'
import type { AnyToolDefinition } from './toolRegistry.js'

function invalidArgumentsResult(error: unknown): CallToolResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            ok: false,
            error: {
              code: 'INVALID_ARGUMENT',
              message: 'Аргументы инструмента не прошли валидацию',
              details: error,
            },
          },
          null,
          2,
        ),
      },
    ],
    isError: true,
  }
}

/**
 * Выполняет инструмент с валидацией аргументов и логированием вызова.
 * Вынесено отдельно от регистрации в MCP SDK, чтобы покрывать юнит-тестами.
 */
export async function executeToolCall(
  tool: AnyToolDefinition,
  args: unknown,
  ctx: CoreContext,
): Promise<CallToolResult> {
  const startedAt = Date.now()
  const parsed = tool.schema.safeParse(args)
  if (!parsed.success) {
    logToolInvalidArguments(tool.name, parsed.error.issues, Date.now() - startedAt)
    return invalidArgumentsResult(parsed.error.issues)
  }

  logToolStart(tool.name, parsed.data, ctx.config)

  try {
    const result = await tool.handler(parsed.data, ctx)
    const durationMs = Date.now() - startedAt
    if (result.ok) {
      logToolSuccess(tool.name, durationMs, ctx.config, result.meta.command)
    } else {
      logToolFailure(tool.name, durationMs, result.error, ctx.config)
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result, null, 2),
        },
      ],
      isError: !result.ok,
    }
  } catch (error) {
    logToolFailure(tool.name, Date.now() - startedAt, error, ctx.config)
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ ok: false, error: serializeError(error) }, null, 2),
        },
      ],
      isError: true,
    }
  }
}

function listProjectNames(ctx: CoreContext): string[] {
  const names = new Set(Object.keys(ctx.config.projects))
  for (const project of scanForProjects(ctx.config)) {
    names.add(project.name)
  }
  return [...names]
}

function readProjectVariable(value: string | string[] | undefined): string {
  const project = Array.isArray(value) ? value[0] : value
  if (typeof project !== 'string' || project === '') {
    throw new Error('В URI ресурса не указан проект')
  }
  return project
}

export function createMcpServer(ctx: CoreContext): McpServer {
  configureLogger(ctx.config.logLevel)

  const server = new McpServer({
    name: 'docker-compose-mcp',
    version: '0.1.0',
  })

  for (const tool of toolDefinitions) {
    server.tool(tool.name, tool.description, tool.schema.shape, async (args) =>
      executeToolCall(tool, args, ctx),
    )
  }

  server.resource(
    'compose_file',
    new ResourceTemplate('compose://{project}/file', {
      list: async () => ({
        resources: listProjectNames(ctx).map((name) => ({
          name: `compose-файл проекта ${name}`,
          uri: `compose://${name}/file`,
          mimeType: 'application/yaml',
        })),
      }),
    }),
    async (uri, variables) => {
      const project = resolveProject(readProjectVariable(variables.project), ctx.config)
      const content = readComposeFile(project, ctx.config)
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/yaml',
            text: content.text,
          },
        ],
      }
    },
  )

  server.resource(
    'compose_config',
    new ResourceTemplate('compose://{project}/config', {
      list: async () => ({
        resources: listProjectNames(ctx).map((name) => ({
          name: `конфигурация проекта ${name}`,
          uri: `compose://${name}/config`,
          mimeType: 'application/json',
        })),
      }),
    }),
    async (uri, variables) => {
      const project = resolveProject(readProjectVariable(variables.project), ctx.config)
      const result = await configForProject(project, {}, ctx)
      if (!result.ok) {
        throw new Error(`Не удалось получить конфигурацию: ${result.error.code}`)
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(result.data.config, null, 2),
          },
        ],
      }
    },
  )

  return server
}
