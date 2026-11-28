import { describe, expect, it } from 'vitest'
import { toolDefinitions } from '../../src/server/toolRegistry.js'

const EXPECTED_TOOLS = [
  'compose_list_projects',
  'compose_ps',
  'compose_config',
  'compose_up',
  'compose_down',
  'compose_stop',
  'compose_build',
  'compose_pull',
  'compose_restart',
  'compose_logs',
  'compose_exec',
]

function findTool(name: string) {
  const tool = toolDefinitions.find((item) => item.name === name)
  if (tool === undefined) {
    throw new Error(`Инструмент не найден: ${name}`)
  }
  return tool
}

describe('toolDefinitions', () => {
  it('содержит полный набор инструментов', () => {
    expect(toolDefinitions.map((tool) => tool.name)).toEqual(EXPECTED_TOOLS)
  })

  it('имена инструментов уникальны', () => {
    const names = toolDefinitions.map((tool) => tool.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('у каждого инструмента есть схема и обработчик', () => {
    for (const tool of toolDefinitions) {
      expect(tool.description.length).toBeGreaterThan(0)
      expect(typeof tool.handler).toBe('function')
      expect(tool.schema).toBeDefined()
    }
  })

  it('compose_ps требует project', () => {
    const tool = findTool('compose_ps')
    expect(tool.schema.safeParse({ project: 'demo' }).success).toBe(true)
    expect(tool.schema.safeParse({}).success).toBe(false)
  })

  it('compose_exec требует непустую команду', () => {
    const tool = findTool('compose_exec')
    expect(
      tool.schema.safeParse({ project: 'demo', service: 'web', command: ['echo', 'hi'] })
        .success,
    ).toBe(true)
    expect(
      tool.schema.safeParse({ project: 'demo', service: 'web', command: [] }).success,
    ).toBe(false)
  })

  it('compose_stop принимает removeContainers и services', () => {
    const tool = findTool('compose_stop')
    expect(tool.schema.safeParse({ project: 'demo' }).success).toBe(true)
    expect(
      tool.schema.safeParse({
        project: 'demo',
        services: ['db'],
        removeContainers: true,
      }).success,
    ).toBe(true)
    expect(tool.schema.safeParse({ project: 'demo', services: [1] }).success).toBe(false)
  })

  it('compose_logs отклоняет отрицательный tail', () => {
    const tool = findTool('compose_logs')
    expect(tool.schema.safeParse({ project: 'demo', tail: -1 }).success).toBe(false)
    expect(tool.schema.safeParse({ project: 'demo', tail: 10 }).success).toBe(true)
  })
})
