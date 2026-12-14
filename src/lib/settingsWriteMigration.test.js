// 0086: the owner write policies on settings must allow priority_rules (the
// Quiet limits card saves it) and keep the owner check and the old keys.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0086_settings_priority_rules_write.sql', import.meta.url)), 'utf8')
const KEYS = ['arive', 'forecast', 'metric_targets', 'priority_rules']

describe('migration 0086', () => {
  for (const name of ['owner insert settings', 'owner update settings']) {
    it(`${name} allows priority_rules and keeps the rest`, () => {
      expect(sql).toContain(`drop policy if exists "${name}" on public.settings`)
      const stmt = sql.slice(sql.indexOf(`create policy "${name}"`)).split(';')[0]
      expect(stmt).toContain('public.is_owner()')
      for (const k of KEYS) expect(stmt).toContain(`'${k}'`)
    })
  }
  it('the update policy checks both using and with check', () => {
    const stmt = sql.slice(sql.indexOf('create policy "owner update settings"')).split(';')[0]
    expect(stmt.match(/public\.is_owner\(\)/g)).toHaveLength(2)
    expect(stmt.match(/'priority_rules'/g)).toHaveLength(2)
  })
})
