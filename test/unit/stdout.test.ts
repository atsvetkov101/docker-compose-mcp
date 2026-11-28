import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const FORBIDDEN_PATTERNS = [
  /console\.log\s*\(/,
  /console\.info\s*\(/,
  /console\.debug\s*\(/,
  /process\.stdout\.write\s*\(/,
]

function collectTypeScriptFiles(directory: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTypeScriptFiles(fullPath))
      continue
    }
    if (entry.name.endsWith('.ts')) {
      files.push(fullPath)
    }
  }
  return files
}

describe('stdout discipline', () => {
  it('в src нет записи в stdout вне dev CLI', () => {
    const sourceRoot = resolve(process.cwd(), 'src')
    const devCli = join(sourceRoot, 'dev', 'coreCli.ts')
    const offenders: string[] = []

    for (const file of collectTypeScriptFiles(sourceRoot)) {
      if (file === devCli) {
        continue
      }
      const content = readFileSync(file, 'utf8')
      for (const pattern of FORBIDDEN_PATTERNS) {
        if (pattern.test(content)) {
          offenders.push(`${file}: ${String(pattern)}`)
        }
      }
    }

    expect(offenders).toEqual([])
  })
})
