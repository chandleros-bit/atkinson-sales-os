// The quiet rule in one place: the edge function and the app run the same code.
import { describe, it, expect } from 'vitest'
import { quietLimitFor, lastTouchAt, humanTouchAt, quietFor, quietDeals, centralDaysBetween } from './quiet-core.ts'

const rules = { quiet_days: 7, quiet_days_by_stage: { 'Application Received': 5, 'Clear to Close': 2 }, use_crm_last_activity_fallback: false }
const NOW = Date.parse('2026-12-10T15:00:00Z') // 9 AM Central

describe('quiet-core', () => {
  it('counts Central calendar days, not UTC days', () => {
    // 05:30 UTC on Dec 9 is 11:30 PM Central on Dec 8: two Central days to
    // 9 AM Dec 10, though only one UTC day.
    expect(centralDaysBetween('2026-12-09T05:30:00Z', NOW)).toBe(2)
  })
  it('limits by stage, falls back, honors null', () => {
    expect(quietLimitFor('Application Received', rules)).toBe(5)
    expect(quietLimitFor('Open', rules)).toBe(7)
    expect(quietLimitFor('X', { ...rules, quiet_days_by_stage: { X: null } })).toBeNull()
  })
  it('never limits a nurture stage unless a limit is explicit', () => {
    expect(quietLimitFor('Nurture', rules)).toBeNull()
    expect(quietLimitFor('Nurture', { ...rules, quiet_days_by_stage: { Nurture: 30 } })).toBe(30)
  })
  it('takes the latest touch, the stage move counting', () => {
    expect(lastTouchAt({ last_outbound_at: '2026-12-01T15:00:00Z', stage_since: '2026-12-05T15:00:00Z' }, rules)).toBe('2026-12-05T15:00:00Z')
  })
  it('counts email always, CRM last activity only when that rule is on', () => {
    const r = { last_outbound_at: '2026-12-01T15:00:00Z', crm_last_activity_at: '2026-12-06T15:00:00Z', last_email_at: '2026-12-03T15:00:00Z' }
    expect(lastTouchAt(r, rules)).toBe('2026-12-03T15:00:00Z')
    expect(lastTouchAt(r, { ...rules, use_crm_last_activity_fallback: true })).toBe('2026-12-06T15:00:00Z')
  })
  it('flags a deal past its limit and sorts the list', () => {
    const rows = [
      { id: 'a', business_id: 'bay', stage: 'Application Received', last_outbound_at: '2026-12-04T15:00:00Z' },
      { id: 'b', business_id: 'bay', stage: 'Clear to Close', last_outbound_at: '2026-12-01T15:00:00Z' },
    ]
    expect(quietFor(rows[0], rules, NOW)).toMatchObject({ daysSinceTouch: 6, limit: 5, over: 1 })
    expect(quietDeals(rows, rules, NOW).map((q) => q.contactId)).toEqual(['b', 'a'])
  })
  it('skips lost, nurture and funded deals', () => {
    const old = { last_outbound_at: '2026-11-01T15:00:00Z' }
    expect(quietFor({ id: 'l', stage: 'Lost', ...old }, rules, NOW)).toBeNull()
    expect(quietFor({ id: 'n', stage: 'Nurture', ...old }, rules, NOW)).toBeNull()
    expect(quietFor({ id: 'f', stage: 'Clear to Close', funded_on: '2026-12-01', ...old }, rules, NOW)).toBeNull()
  })
  it('falls back to crm_created_at when there is no touch', () => {
    expect(quietFor({ id: 'c', stage: 'Open', crm_created_at: '2026-11-01T15:00:00Z' }, rules, NOW)).toMatchObject({ daysSinceTouch: 39, limit: 7 })
  })
  it('uses a custom day counter when given one', () => {
    const q = quietFor({ id: 'a', stage: 'Open', last_outbound_at: '2026-12-09T15:00:00Z' }, rules, NOW, () => 99)
    expect(q).toMatchObject({ daysSinceTouch: 99 })
    expect(quietDeals([{ id: 'a', stage: 'Open', last_outbound_at: 'x' }], rules, NOW, () => 99)).toHaveLength(1)
  })
  it('humanTouchAt ignores CRM activity unless on, and tolerates missing rules', () => {
    const r = { last_outbound_at: '2026-12-01T15:00:00Z', last_inbound_at: '2026-12-02T15:00:00Z', crm_last_activity_at: '2026-12-06T15:00:00Z' }
    expect(humanTouchAt(r, {})).toBe('2026-12-02T15:00:00Z')
    expect(humanTouchAt(r, undefined)).toBe('2026-12-02T15:00:00Z')
    expect(humanTouchAt(r, { use_crm_last_activity_fallback: true })).toBe('2026-12-06T15:00:00Z')
  })
})
