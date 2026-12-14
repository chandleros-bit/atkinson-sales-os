// Migration 0088: the nightly where-it-stands job.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0088_where_it_stands_cron.sql', import.meta.url)), 'utf8')

describe('migration 0088', () => {
  it('schedules the job by name at 09:30 UTC through invoke_edge', () => {
    expect(sql).toMatch(/cron\.schedule\(\s*'where-it-stands-nightly',\s*'30 9 \* \* \*'/)
    expect(sql).toMatch(/private\.invoke_edge\(%L, %s\);', 'where-it-stands', 150000/)
  })
  it('fails loudly when Vault secrets or invoke_edge are missing', () => {
    for (const k of ['project_url', 'anon_key', 'cron_secret']) expect(sql).toContain(`'${k}'`)
    expect(sql).toMatch(/raise exception 'Vault is missing/)
    expect(sql).toMatch(/to_regprocedure\('private\.invoke_edge\(text,integer\)'\) is null/)
  })
  it('never hard-codes an address or key', () => {
    expect(sql).not.toMatch(/supabase\.co|\/functions\/v1\/|eyJ[A-Za-z0-9_-]{10,}/)
  })
  it('says what 09:30 UTC is in Central time', () => {
    expect(sql).toMatch(/3:30 AM CST/)
    expect(sql).toMatch(/4:30 AM CDT/)
  })
})
