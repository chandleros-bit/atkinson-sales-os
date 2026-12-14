// The migration seeds the same limits as DEFAULT_RULES, and only when the
// key is missing (never over an edited value).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { DEFAULT_RULES } from './priorityQueue'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0084_quiet_days_by_stage.sql', import.meta.url)), 'utf8')

describe('migration 0084', () => {
  it('seeds DEFAULT_RULES.quiet_days_by_stage', () => {
    const pairs = Object.fromEntries([...sql.matchAll(/'([^']+)',\s*(\d+|null)/g)].map(([, k, v]) => [k, v === 'null' ? null : Number(v)]))
    expect(pairs).toEqual(DEFAULT_RULES.quiet_days_by_stage)
  })
  it('only adds the key when missing', () => {
    expect(sql).toMatch(/not \(value \? 'quiet_days_by_stage'\)/)
  })
})
