import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0090_reply_candidates.sql', import.meta.url)), 'utf8')

describe('migration 0090', () => {
  it('is a security-invoker view', () => {
    expect(sql).toMatch(/create or replace view public\.v_reply_candidates\s+with \(security_invoker = on\)/)
  })
  it('compares the latest inbound with his latest outbound email, outbound call or note (not bot notes)', () => {
    expect(sql).toMatch(/direction = 'inbound'/)
    expect(sql).toMatch(/type = 'note'/)
    expect(sql).not.toMatch(/bot_note/)
    expect(sql).toMatch(/o\.at is null or i\.occurred_at > o\.at/)
  })
  it('an automated FUB drip (actionPlanId) is not his touch', () => {
    expect(sql).toMatch(/coalesce\(a\.raw->>'actionPlanId', ''\) = ''/)
  })
  it('reads the FUB body excerpt first and the FUB from address', () => {
    expect(sql).toMatch(/coalesce\(i\.raw->>'bodyExcerpt'/)
    expect(sql).toMatch(/i\.raw->'addresses'->'from'->>0/)
  })
  it('backfills the direction of stored FUB emails from their status, before the view', () => {
    expect(sql).toMatch(/update public\.activities set direction = case lower\(raw->>'status'\) when 'received' then 'inbound' when 'sent' then 'outbound' end/)
    expect(sql).toMatch(/source_crm = 'fub' and type = 'email' and direction is null and lower\(raw->>'status'\) in \('received','sent'\)/)
    expect(sql.indexOf('update public.activities')).toBeLessThan(sql.indexOf('create or replace view'))
  })
  it('breaks a same-time tie on the activity id', () => {
    expect(sql).toMatch(/order by a\.contact_id, a\.occurred_at desc, a\.id desc/)
  })
  it('has the columns the app reads', () => {
    for (const col of ['i.id', 'i.contact_id', 'i.business_id', 'i.occurred_at', 'as subject', 'as from_email', 'as body', 'c.name', 'c.email']) {
      expect(sql).toContain(col)
    }
  })
  it('is readable by signed-in users only, like the other views', () => {
    expect(sql).toMatch(/revoke all on public\.v_reply_candidates from anon;/)
    expect(sql).toMatch(/grant select on public\.v_reply_candidates to authenticated;/)
  })
})
