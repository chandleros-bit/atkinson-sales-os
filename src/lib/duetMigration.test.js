// Migrations 0091 (bot_drafts FUB note id, first enrichment view), 0092 (quiet-publish cron)
// and 0093 (enrichment view from [CA enrich] notes).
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

describe('migration 0093', () => {
  const sql = read('0093_enrich_from_notes.sql')
  it('replaces the view, owner-readable only, still security invoker', () => {
    expect(sql).toMatch(/create or replace view public\.v_enrich_progress\s+with \(security_invoker = on\)/)
    expect(sql).toMatch(/revoke all on public\.v_enrich_progress from anon;/)
    expect(sql).toMatch(/grant select on public\.v_enrich_progress to authenticated;/)
  })
  it('keeps the 0091 columns, in the same order', () => {
    const cols = [...sql.matchAll(/\bas (total|checked|last_date|last_checked|last_matched|last_title_rep)[,;]$/gm)].map((m) => m[1])
    expect(cols).toEqual(['total', 'checked', 'last_date', 'last_checked', 'last_matched', 'last_title_rep'])
    expect(sql).toMatch(/::int as total/)
    expect(sql).toMatch(/::int as last_title_rep/)
  })
  it('reads bot_note activities for Bayway past clients, never custom fields', () => {
    expect(sql).not.toMatch(/customCA/)
    expect(sql).toMatch(/lower\(coalesce\(raw->>'source', ''\)\) = 'past client'/)
    expect(sql).toMatch(/a\.business_id = 'bay'/)
    expect(sql).toMatch(/a\.type = 'bot_note'/)
    expect(sql).toMatch(/join pc on pc\.id = a\.contact_id/)
    expect(sql).toMatch(/\[ca enrich\]/)
  })
  it('takes the newest note per contact and parses the date and status from the body', () => {
    expect(sql).toMatch(/distinct on \(a\.contact_id\)/)
    expect(sql).toMatch(/order by a\.contact_id, a\.occurred_at desc nulls last, a\.id desc/)
    expect(sql).toContain("'checked:[[:space:]]*([0-9]{4}-[0-9]{2}-[0-9]{2})'")
    expect(sql).toContain("'status:[[:space:]]*(matched|needs title rep|not found)'")
    expect(sql).toMatch(/lower\(a\.raw->>'body'\)/)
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
