// Migrations 0091 (bot_drafts FUB note id, enrichment view) and 0092 (quiet-publish cron).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (f) => readFileSync(fileURLToPath(new URL(`../../supabase/migrations/${f}`, import.meta.url)), 'utf8')

describe('migration 0091', () => {
  const sql = read('0091_bot_drafts_fub_note.sql')
  it('makes FUB note ids unique on bot_drafts', () => {
    expect(sql).toMatch(/add column if not exists fub_note_id text generated always as \(meta->>'fub_note_id'\) stored/)
    expect(sql).toMatch(/create unique index if not exists bot_drafts_fub_note_id_key on public\.bot_drafts \(fub_note_id\)/)
  })
  it('adds the enrichment progress view, owner-readable only', () => {
    expect(sql).toMatch(/create or replace view public\.v_enrich_progress\s+with \(security_invoker = on\)/)
    expect(sql).toMatch(/customCAEnrichChecked/)
    expect(sql).toMatch(/revoke all on public\.v_enrich_progress from anon;/)
    expect(sql).toMatch(/grant select on public\.v_enrich_progress to authenticated;/)
  })
  it('compares the checked date on its YYYY-MM-DD part', () => {
    expect(sql).toMatch(/left\(raw->>'customCAEnrichChecked', 10\)/)
  })
})

describe('migration 0092', () => {
  const sql = read('0092_quiet_publish_cron.sql')
  it('schedules quiet-publish weekdays at 12:30 UTC through invoke_edge', () => {
    expect(sql).toMatch(/cron\.schedule\(\s*'quiet-publish-weekdays',\s*'30 12 \* \* 1-5'/)
    expect(sql).toMatch(/private\.invoke_edge\(%L, %s\);', 'quiet-publish', 150000/)
  })
  it('fails loudly when Vault secrets or invoke_edge are missing', () => {
    for (const k of ['project_url', 'anon_key', 'cron_secret']) expect(sql).toContain(`'${k}'`)
    expect(sql).toMatch(/raise exception 'Vault is missing/)
    expect(sql).toMatch(/to_regprocedure\('private\.invoke_edge\(text,integer\)'\) is null/)
  })
  it('never hard-codes an address or key', () => {
    expect(sql).not.toMatch(/supabase\.co|\/functions\/v1\/|eyJ[A-Za-z0-9_-]{10,}/)
  })
  it('says what 12:30 UTC is in Central time', () => {
    expect(sql).toMatch(/6:30 AM CST/)
    expect(sql).toMatch(/7:30 AM CDT/)
  })
})
