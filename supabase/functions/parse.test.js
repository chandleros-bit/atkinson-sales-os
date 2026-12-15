// Every edge function and shared module must at least parse as TypeScript.
// Vitest only imports the helpers that have tests, so a broken index.ts would
// otherwise go unnoticed until deploy.
import { describe, it, expect } from 'vitest'
import { transform } from 'esbuild'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const files = [
  ...readdirSync(here)
    .filter((n) => statSync(join(here, n)).isDirectory() && n !== '_shared')
    .map((n) => join(n, 'index.ts')),
  ...readdirSync(join(here, '_shared')).filter((n) => n.endsWith('.ts')).map((n) => join('_shared', n)),
].filter((f) => {
  try { return statSync(join(here, f)).isFile() } catch { return false }
})

describe('edge function sources parse', () => {
  it('finds the files', () => expect(files.length).toBeGreaterThan(20))
  for (const f of files) {
    it(f, async () => {
      await expect(transform(readFileSync(join(here, f), 'utf8'), { loader: 'ts', sourcefile: f })).resolves.toBeTruthy()
    })
  }
})
