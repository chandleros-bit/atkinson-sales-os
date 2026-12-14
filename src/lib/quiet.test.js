import { describe, it, expect } from 'vitest'
import { quietLimitFor, lastTouchAt, quietFor, quietDeals, withSignals } from './quiet'
import { DEFAULT_RULES } from './priorityQueue'

// Local times, as in cardHealth.test.js. 2026-12-10 is a Thursday.
const NOW = new Date('2026-12-10T09:00:00').getTime()
const daysAgo = (n) => {
  const d = new Date(NOW)
  d.setDate(d.getDate() - n)
  return d.toISOString()
}
const rules = DEFAULT_RULES
const row = (o = {}) => ({ id: 'x', business_id: 'bay', stage: 'Application Received', ...o })

describe('quietLimitFor', () => {
  it('uses the stage limit', () => {
    expect(quietLimitFor('Pre-Approved', rules)).toBe(8)
    expect(quietLimitFor('Open', rules)).toBe(3)
  })
  it('falls back to quiet_days for unknown stages', () => {
    expect(quietLimitFor('Something new', rules)).toBe(7)
  })
  it('honors null as never', () => {
    expect(quietLimitFor('Pre-Approved', { ...rules, quiet_days_by_stage: { 'Pre-Approved': null } })).toBeNull()
  })
})

describe('lastTouchAt', () => {
  it('takes the latest of calls, notes, the stage move and email', () => {
    const r = row({ last_outbound_at: daysAgo(6), last_inbound_at: daysAgo(9), stage_since: daysAgo(4), last_email_at: daysAgo(2) })
    expect(lastTouchAt(r, rules)).toBe(daysAgo(2))
  })
  it('is null with nothing at all', () => {
    expect(lastTouchAt(row(), rules)).toBeNull()
  })
})

describe('quietFor', () => {
  it('flags a deal past its stage limit', () => {
    const q = quietFor(row({ last_outbound_at: daysAgo(6) }), rules, NOW)
    expect(q).toEqual({ daysSinceTouch: 6, limit: 5, over: 1, text: 'Quiet 6d / limit 5' })
  })
  it('is quiet-free at the limit itself', () => {
    expect(quietFor(row({ last_outbound_at: daysAgo(5) }), rules, NOW)).toBeNull()
  })
  it('measures a never-touched lead from when it arrived', () => {
    const q = quietFor(row({ stage: 'New Lead', crm_created_at: daysAgo(3) }), rules, NOW)
    expect(q.daysSinceTouch).toBe(3)
    expect(q.over).toBe(2)
  })
  it('a stage move resets the clock', () => {
    expect(quietFor(row({ last_outbound_at: daysAgo(20), stage_since: daysAgo(1) }), rules, NOW)).toBeNull()
  })
  it('never for lost leads or null limits', () => {
    expect(quietFor(row({ stage: 'Lost', last_outbound_at: daysAgo(90) }), rules, NOW)).toBeNull()
    expect(quietFor(row({ last_outbound_at: daysAgo(90) }), { ...rules, quiet_days_by_stage: { 'Application Received': null } }, NOW)).toBeNull()
  })
  it('never for MPG plain Nurture, but Bayway Nurture / Credit Repair keeps its limit', () => {
    expect(quietFor(row({ business_id: 'mpg', stage: 'Nurture', last_outbound_at: daysAgo(30) }), rules, NOW)).toBeNull()
    expect(quietLimitFor('Nurture / Credit Repair', rules)).toBe(30)
  })
  it('CRM last activity counts as a touch only when the fallback rule is on', () => {
    const r = row({ last_outbound_at: daysAgo(9), crm_last_activity_at: daysAgo(1) })
    expect(quietFor(r, rules, NOW)).toBeNull()
    expect(quietFor(r, { ...rules, use_crm_last_activity_fallback: false }, NOW)).not.toBeNull()
  })
  it('never for a funded loan: a funded deal is not going quiet', () => {
    const funded = row({ stage: 'Funded this month', funded_on: '2026-12-01', last_outbound_at: daysAgo(20) })
    expect(quietFor(funded, rules, NOW)).toBeNull()
    expect(quietFor({ ...funded, funded_on: null }, rules, NOW)).not.toBeNull()
  })
  it('is null with no touches and no created date', () => {
    expect(quietFor(row(), rules, NOW)).toBeNull()
  })
  it('works for MPG stages', () => {
    expect(quietFor(row({ business_id: 'mpg', stage: 'Open', last_outbound_at: daysAgo(4) }), rules, NOW).limit).toBe(3)
  })
})

describe('quietDeals', () => {
  it('lists quiet deals, most days over the limit first', () => {
    const rows = [
      row({ id: 'a', last_outbound_at: daysAgo(6) }),
      row({ id: 'b', stage: 'Clear to Close', last_outbound_at: daysAgo(9) }),
      row({ id: 'c', last_outbound_at: daysAgo(1) }),
    ]
    expect(quietDeals(rows, rules, NOW)).toEqual([
      { contactId: 'b', biz: 'bay', stage: 'Clear to Close', daysSinceTouch: 9, limit: 2, over: 7 },
      { contactId: 'a', biz: 'bay', stage: 'Application Received', daysSinceTouch: 6, limit: 5, over: 1 },
    ])
  })
})

describe('withSignals', () => {
  it('adds the touch columns from v_lead_signals by id', () => {
    const rows = [{ id: 'a', stage: 'Open' }, { id: 'b', stage: 'Open' }]
    const signals = [{ id: 'a', last_outbound_at: 'x', last_inbound_at: 'y', crm_last_activity_at: 'z', last_email_at: 'e' }]
    expect(withSignals(rows, signals)).toEqual([
      { id: 'a', stage: 'Open', last_outbound_at: 'x', last_inbound_at: 'y', crm_last_activity_at: 'z', last_email_at: 'e' },
      { id: 'b', stage: 'Open' },
    ])
  })
})
