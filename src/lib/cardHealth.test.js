import { describe, it, expect } from 'vitest'
import { nextStep, stuckFor, cardHealth, healthPills, healthRank, sortByHealth, columnSummary, healthMix, mixLabel, speedToLead, formatElapsed, lateLeadCount, titleFor } from './cardHealth'
import { DEFAULT_RULES } from './priorityQueue'

// Local times (no Z), the same convention as priorityQueue.test.js.
// 2026-10-18 is a Sunday.
const NOW = new Date('2026-10-18T09:00:00').getTime()
const daysAgo = (n, hh = '09:00:00') => {
  const d = new Date(NOW)
  d.setDate(d.getDate() - n)
  const p = (x) => String(x).padStart(2, '0')
  return new Date(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${hh}`).toISOString()
}
const rules = DEFAULT_RULES
const row = (o = {}) => ({
  id: o.id || 'x',
  stage: 'Contacted/Working',
  stage_since: null,
  open_task_count: 0,
  oldest_open_due_at: null,
  last_touch_at: null,
  ...o,
})

describe('nextStep', () => {
  it('none when nothing is open', () => {
    expect(nextStep(row(), NOW)).toEqual({ state: 'none', text: 'No next step' })
  })
  it('a lead on the call cadence with nothing open is on the cadence, not "No next step"', () => {
    for (const stage of ['New Lead', 'Attempted', 'Not Contacted', 'Initial Lead Follow Up']) {
      expect(nextStep(row({ stage }), NOW)).toEqual({ state: 'cadence', text: 'Call cadence' })
    }
    // A real task on a cadence lead still shows.
    expect(nextStep(row({ stage: 'Attempted', open_task_count: 1, oldest_open_due_at: daysAgo(2) }), NOW)).toMatchObject({ state: 'overdue' })
  })
  it('overdue by whole local days', () => {
    expect(nextStep(row({ open_task_count: 1, oldest_open_due_at: daysAgo(1) }), NOW)).toMatchObject({ state: 'overdue', text: 'Follow-up 1 day overdue' })
    expect(nextStep(row({ open_task_count: 2, oldest_open_due_at: daysAgo(3) }), NOW)).toMatchObject({ state: 'overdue', text: 'Follow-up 3 days overdue' })
  })
  it('due today, including later today', () => {
    expect(nextStep(row({ open_task_count: 1, oldest_open_due_at: daysAgo(0, '17:00:00') }), NOW)).toEqual({ state: 'today', text: 'Due today' })
  })
  it('scheduled shows the weekday and date', () => {
    expect(nextStep(row({ open_task_count: 1, oldest_open_due_at: daysAgo(-5) }), NOW)).toEqual({ state: 'scheduled', text: 'Next: Fri, Oct 23' })
  })
  it('an open task with no due date still counts as a next step', () => {
    expect(nextStep(row({ open_task_count: 1, oldest_open_due_at: null }), NOW)).toEqual({ state: 'scheduled', text: 'Task open · no date' })
  })
  it('parked and lost leads show nothing', () => {
    expect(nextStep(row({ stage: 'Nurture / Credit Repair' }), NOW).state).toBe('parked')
    expect(nextStep(row({ stage: 'Lost' }), NOW).state).toBe('parked')
  })
})

describe('stuckFor', () => {
  it('flags at the per-stage limit', () => {
    expect(stuckFor(row({ stage_since: daysAgo(7) }), rules, NOW)).toEqual({ days: 7, text: '7d in Contacted/Working' })
    expect(stuckFor(row({ stage_since: daysAgo(6) }), rules, NOW)).toBeNull()
  })
  it('falls back to stuck_days for MPG statuses', () => {
    expect(stuckFor(row({ stage: 'Pending', stage_since: daysAgo(14) }), rules, NOW)).toEqual({ days: 14, text: '14d in Pending' })
    expect(stuckFor(row({ stage: 'Pending', stage_since: daysAgo(13) }), rules, NOW)).toBeNull()
  })
  it('never for unknown stage dates or parked leads', () => {
    expect(stuckFor(row({ stage_since: null }), rules, NOW)).toBeNull()
    expect(stuckFor(row({ stage: 'Nurture / Credit Repair', stage_since: daysAgo(90) }), rules, NOW)).toBeNull()
  })
  it('never for a lead on the call cadence', () => {
    expect(stuckFor(row({ stage: 'Attempted', stage_since: daysAgo(30) }), rules, NOW)).toBeNull()
    expect(stuckFor(row({ stage: 'New Lead', stage_since: daysAgo(30) }), rules, NOW)).toBeNull()
    expect(stuckFor(row({ stage: 'Initial Lead Follow Up', stage_since: daysAgo(30) }), rules, NOW)).toBeNull()
  })
})

describe('ordering and summary', () => {
  const overdue = row({ id: 'overdue', open_task_count: 1, oldest_open_due_at: daysAgo(2) })
  const stuck = row({ id: 'stuck', open_task_count: 1, oldest_open_due_at: daysAgo(-3), stage_since: daysAgo(8) })
  const none = row({ id: 'none' })
  const today = row({ id: 'today', open_task_count: 1, oldest_open_due_at: daysAgo(0, '15:00:00') })
  const scheduled = row({ id: 'scheduled', open_task_count: 1, oldest_open_due_at: daysAgo(-2) })

  it('ranks overdue, due today, nothing scheduled, then future (spec 2026-12-10)', () => {
    const ids = sortByHealth([scheduled, today, none, stuck, overdue], rules, NOW).map((r) => r.id)
    expect(ids.slice(0, 3)).toEqual(['overdue', 'today', 'none'])
    // stuck has a future task: it sorts with the scheduled ones now.
    expect(ids.slice(3).sort()).toEqual(['scheduled', 'stuck'])
  })
  it('keeps oldest-touch-first inside a rank', () => {
    const a = row({ id: 'a', last_touch_at: daysAgo(1) })
    const b = row({ id: 'b', last_touch_at: daysAgo(9) })
    expect(sortByHealth([a, b], rules, NOW).map((r) => r.id)).toEqual(['b', 'a'])
  })
  it('healthRank puts an overdue stuck card with the overdue ones', () => {
    const both = row({ open_task_count: 1, oldest_open_due_at: daysAgo(1), stage_since: daysAgo(30) })
    expect(healthRank(cardHealth(both, rules, NOW))).toBe(healthRank(cardHealth(overdue, rules, NOW)))
  })
  it('summarises a column with overdue and quiet counts', () => {
    const quiet = row({ id: 'quiet', last_outbound_at: daysAgo(9) })
    expect(columnSummary([overdue, quiet, none], rules, NOW)).toBe('1 overdue · 1 quiet')
    expect(columnSummary([scheduled], rules, NOW)).toBe('')
  })
})

describe('speedToLead', () => {
  const fresh = (o = {}) => row({ stage: 'New Lead', crm_created_at: daysAgo(0, '08:56:00'), last_outbound_call_at: null, ...o })

  it('runs on a new, uncalled lead and turns late at speed_to_lead_minutes', () => {
    expect(speedToLead(fresh(), rules, NOW)).toEqual({ minutes: 4, late: false, text: '4m · not called' })
    expect(speedToLead(fresh({ crm_created_at: daysAgo(0, '08:55:00') }), rules, NOW)).toEqual({ minutes: 5, late: true, text: '5m · not called' })
  })
  it('also runs on MPG Not Contacted, not on Open (in contact)', () => {
    expect(speedToLead(fresh({ stage: 'Not Contacted' }), rules, NOW)).not.toBeNull()
    expect(speedToLead(fresh({ stage: 'Open' }), rules, NOW)).toBeNull()
  })
  it('stops once called, outside the first column, or after new_lead_days', () => {
    expect(speedToLead(fresh({ last_outbound_call_at: daysAgo(0, '08:58:00') }), rules, NOW)).toBeNull()
    expect(speedToLead(fresh({ stage: 'Attempted' }), rules, NOW)).toBeNull()
    expect(speedToLead(fresh({ crm_created_at: daysAgo(8) }), rules, NOW)).toBeNull()
    expect(speedToLead(fresh({ crm_created_at: null }), rules, NOW)).toBeNull()
  })
})

describe('formatElapsed', () => {
  it('minutes, hours and minutes, then days', () => {
    expect(formatElapsed(0)).toBe('0m')
    expect(formatElapsed(59)).toBe('59m')
    expect(formatElapsed(60)).toBe('1h')
    expect(formatElapsed(72)).toBe('1h 12m')
    expect(formatElapsed(47 * 60 + 59)).toBe('47h 59m')
    expect(formatElapsed(48 * 60)).toBe('2d')
  })
})

describe('speed in health and ordering', () => {
  it('cardHealth carries speed, and new uncalled leads sort first, late ones before fresh ones', () => {
    const late = row({ id: 'late', stage: 'New Lead', crm_created_at: daysAgo(0, '08:00:00') })
    const freshLead = row({ id: 'fresh', stage: 'New Lead', crm_created_at: daysAgo(0, '08:58:00') })
    const overdue = row({ id: 'overdue', stage: 'New Lead', crm_created_at: daysAgo(30), open_task_count: 1, oldest_open_due_at: daysAgo(2) })
    expect(cardHealth(late, rules, NOW).speed).toMatchObject({ late: true })
    expect(sortByHealth([overdue, freshLead, late], rules, NOW).map((r) => r.id)).toEqual(['late', 'fresh', 'overdue'])
  })
})

describe('tab title', () => {
  it('counts late new leads across both books', () => {
    const rows = [
      row({ stage: 'New Lead', crm_created_at: daysAgo(0, '08:00:00') }),
      row({ stage: 'Not Contacted', crm_created_at: daysAgo(0, '08:30:00') }),
      row({ stage: 'New Lead', crm_created_at: daysAgo(0, '08:58:00') }),
      row({ stage: 'New Lead', crm_created_at: daysAgo(0, '08:00:00'), last_outbound_call_at: daysAgo(0, '08:10:00') }),
    ]
    expect(lateLeadCount(rows, rules, NOW)).toBe(2)
  })
  it('prefixes the title only when someone is waiting', () => {
    expect(titleFor(0)).toBe('Atkinson Sales OS')
    expect(titleFor(1)).toBe('(1) New lead waiting · Atkinson Sales OS')
    expect(titleFor(3)).toBe('(3) New leads waiting · Atkinson Sales OS')
  })
})

describe('healthPills', () => {
  const h = (o) => ({ next: { state: 'none', text: 'No next step' }, stuck: null, speed: null, ...o })
  it('nothing without health', () => {
    expect(healthPills(null)).toEqual([])
  })
  it('next step with its tone', () => {
    expect(healthPills(h({ next: { state: 'overdue', text: 'Follow-up 2 days overdue' } }))).toEqual([
      { key: 'overdue', tone: 'neg', text: 'Follow-up 2 days overdue' },
    ])
    expect(healthPills(h({ next: { state: 'today', text: 'Due today' } }))[0].tone).toBe('pos')
    expect(healthPills(h({ next: { state: 'scheduled', text: 'Next: Mon' } }))[0].tone).toBe('neutral')
    expect(healthPills(h())[0].tone).toBe('warn')
  })
  it('speed-to-lead replaces the next step; stuck rides along', () => {
    const pills = healthPills(h({ speed: { late: true, text: '9m · not called' }, stuck: { days: 3, text: '3d in New Lead' } }))
    expect(pills.map((p) => [p.key, p.tone])).toEqual([['speed', 'neg'], ['stuck', 'warn']])
  })
  it('parked leads get no next-step pill', () => {
    expect(healthPills(h({ next: { state: 'parked', text: '' } }))).toEqual([])
  })
})

describe('temperature pills', () => {
  it('leads with the temperature pill, tinted by heat', () => {
    expect(healthPills(cardHealth(row({ temperature: 'hot' }), rules, NOW))[0]).toEqual({ key: 'temp', tone: 'neg', text: 'Hot' })
    expect(healthPills(cardHealth(row({ temperature: 'warm' }), rules, NOW))[0]).toEqual({ key: 'temp', tone: 'warn', text: 'Warm' })
    expect(healthPills(cardHealth(row({ temperature: 'cold' }), rules, NOW))[0]).toEqual({ key: 'temp', tone: 'neutral', text: 'Cold' })
  })
  it('adds Cold, but active when the score rose since the rating', () => {
    const r = row({ temperature: 'cold', rating: { temperature: 'cold', score_at_rating: 5, current_score: 40 } })
    expect(healthPills(cardHealth(r, rules, NOW)).map((p) => p.key)).toContain('cold_active')
  })
  it('ignores an unknown temperature', () => {
    expect(healthPills(cardHealth(row({ temperature: 'lukewarm' }), rules, NOW)).map((p) => p.key)).toEqual(['none'])
  })
  it('unrated cards are unchanged', () => {
    expect(healthPills(cardHealth(row(), rules, NOW)).map((p) => p.key)).toEqual(['none'])
  })
})

describe('quiet in health', () => {
  it('cardHealth carries quiet', () => {
    const h = cardHealth(row({ last_outbound_at: daysAgo(9) }), rules, NOW)
    expect(h.quiet).toEqual({ daysSinceTouch: 9, limit: 5, over: 4, text: 'Quiet 9d / limit 5' })
  })
  it('shows a quiet pill in place of a stuck one', () => {
    const h = cardHealth(row({ last_outbound_at: daysAgo(9), stage_since: daysAgo(30), open_task_count: 1, oldest_open_due_at: daysAgo(-2) }), rules, NOW)
    const keys = healthPills(h).map((p) => p.key)
    expect(keys).toContain('quiet')
    expect(keys).not.toContain('stuck')
  })
  it('colors the next step: overdue red, today green, none amber, scheduled grey', () => {
    const tone = (r) => healthPills(cardHealth(r, rules, NOW)).find((p) => ['overdue', 'today', 'none', 'scheduled'].includes(p.key)).tone
    expect(tone(row({ open_task_count: 1, oldest_open_due_at: daysAgo(2), last_outbound_at: daysAgo(0) }))).toBe('neg')
    expect(tone(row({ open_task_count: 1, oldest_open_due_at: daysAgo(0, '15:00:00'), last_outbound_at: daysAgo(0) }))).toBe('pos')
    expect(tone(row({ last_outbound_at: daysAgo(0) }))).toBe('warn')
    expect(tone(row({ open_task_count: 1, oldest_open_due_at: daysAgo(-2), last_outbound_at: daysAgo(0) }))).toBe('neutral')
  })
})

describe('healthMix', () => {
  it('sorts a column into needs you, nothing booked, and on track', () => {
    const cards = [
      row({ id: 'late', open_task_count: 1, oldest_open_due_at: daysAgo(2) }),
      row({ id: 'none' }),
      row({ id: 'today', open_task_count: 1, oldest_open_due_at: daysAgo(0, '17:00:00') }),
      row({ id: 'cadence', stage: 'Attempted' }),
      row({ id: 'parked', stage: 'Nurture / Credit Repair' }),
    ]
    expect(healthMix(cards, rules, NOW)).toEqual({ neg: 1, warn: 1, pos: 2 })
  })
  it('counts only quiet against an Arive column', () => {
    const cards = [row({ id: 'a', stage: 'Processing' }), row({ id: 'b', stage: 'Processing' })]
    expect(healthMix(cards, rules, NOW, { loansOnly: true })).toEqual({ neg: 0, warn: 0, pos: 2 })
  })
  it('labels the mix, skipping empty parts', () => {
    expect(mixLabel({ neg: 1, warn: 0, pos: 3 })).toBe('1 needs you · 3 on track')
    expect(mixLabel({ neg: 2, warn: 1, pos: 0 })).toBe('2 need you · 1 with nothing booked or stuck')
  })
})
