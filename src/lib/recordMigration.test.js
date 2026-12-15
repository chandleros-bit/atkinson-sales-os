// Migration 0087: three owner-only tables and the stage-event trigger.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0087_record_page.sql', import.meta.url)), 'utf8')

describe('migration 0087', () => {
  it('creates the three tables', () => {
    for (const t of ['lead_quick_facts', 'contact_summaries', 'contact_stage_events']) {
      expect(sql).toMatch(new RegExp(`create table if not exists public\\.${t}`))
      expect(sql).toMatch(new RegExp(`alter table public\\.${t} enable row level security`))
    }
  })
  it('limits quick facts to the four fields', () => {
    expect(sql).toMatch(/field in \('price_range', 'program', 'timeline', 'credit_range'\)/)
  })
  it('keeps every policy owner-only', () => {
    const policies = [...sql.matchAll(/create policy[^;]+;/g)].map((m) => m[0])
    expect(policies.length).toBe(3)
    for (const p of policies) expect(p).toMatch(/public\.is_owner\(\)/)
  })
  it('logs a stage_key change after any update where it differs', () => {
    expect(sql).toMatch(/after update on public\.contacts/)
    expect(sql).toMatch(/when \(old\.stage_key is distinct from new\.stage_key\)/)
    expect(sql).not.toMatch(/update of stage_key/)
  })
  it('runs the trigger function as definer so RLS cannot block the insert', () => {
    expect(sql).toMatch(/security definer set search_path = public/)
    expect(sql).toMatch(/revoke execute on function public\.log_contact_stage\(\) from public, anon, authenticated/)
  })
})

describe('migration 0087 summaries', () => {
  it('keeps a last-attempt time beside generated_at', () => {
    expect(sql).toMatch(/attempted_at timestamptz/)
    expect(sql).toMatch(/alter table public\.contact_summaries add column if not exists attempted_at timestamptz;/)
  })
})
