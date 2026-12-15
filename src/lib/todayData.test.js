import { describe, it, expect } from 'vitest'
import { assembleToday, countVisitPlaces } from './todayData'
import { resolveRules } from './priorityQueue'

// Wed 2026-12-16 10:00 local.
const NOW = new Date('2026-12-16T10:00:00').getTime()
const iso = (d, t = '09:00:00') => new Date(`${d}T${t}`).toISOString()

const RULES = resolveRules({ quiet_days_by_stage: { Disclosed: 3 } })

// Up Next rows (usePriorityQueue().queue): v_lead_signals rows + bucket.
const upNext = [
  { id: 'r1', bucket: 'reached_out', reasons: ['reached_out'], business_id: 'bay', name: 'Rita Reply', phone: '5550000001', last_inbound_at: iso('2026-12-16', '08:00:00') },
  { id: 'o1', bucket: 'overdue', reasons: ['overdue'], business_id: 'bay', name: 'Omar Overdue', phone: '5550000002', open_task_count: 1, oldest_open_due_at: iso('2026-12-14') },
  { id: 's1', bucket: 'overdue', reasons: ['overdue'], business_id: 'bay', name: 'Sam Skipped', phone: '5550000003', open_task_count: 1, oldest_open_due_at: iso('2026-12-14') },
]
// v_lead_signals rows (usePriorityQueue().signals): two quiet deals, one per book.
const signals = [
  { id: 'q1', business_id: 'bay', stage: 'Disclosed', name: 'Quinn Quiet', phone: '5550000010', stage_since: iso('2026-12-01'), last_outbound_at: iso('2026-12-05') },
  { id: 'qb', business_id: 'bay', stage: 'Disclosed', name: 'Bad Number', phone: '5550000011', stage_since: iso('2026-12-01'), last_outbound_at: iso('2026-12-05') },
  { id: 'qm', business_id: 'mpg', stage: 'Disclosed', name: 'Mia Merchant', phone: '5550000012', stage_since: iso('2026-12-01'), last_outbound_at: iso('2026-12-05') },
]
const picks = [{ id: 'p1', contact_id: 'pc1', pick_date: '2026-12-16', status: 'pending', created_at: iso('2026-12-16', '06:00:00'), contacts: { id: 'pc1', name: 'Paula Past', phone: '5550000020' } }]
const drafts = [
  { id: 'd1', business_id: 'bay', bot: 'crm', draft_type: 'email', contact_id: 'h1', to_name: 'Hank', created_at: iso('2026-12-16', '07:00:00') },
  { id: 'd2', business_id: 'mpg', bot: 'crm', draft_type: 'email', contact_id: 'h2', to_name: 'Maude', created_at: iso('2026-12-16', '07:00:00') },
]
// A bay loan with a lock expiring in 3 days (a hard date).
const loans = [{ id: 'L1', business_id: 'bay', stage_group: 'closing', stage: 'Processing', borrower_name: 'Lou Loan', lock_expires_on: '2026-12-19', contact_id: 'c9' }]

const base = (over = {}) => ({
  biz: 'all',
  now: NOW,
  dial: { rows: [], skips: new Set(['s1', 'qb']), badNumbers: new Set(['qb']) },
  ratings: new Map(),
  work: { pipeline: [], tasks: [], workItems: [] },
  pq: { queue: upNext, signals, rules: RULES },
  touched: { bay: 3, mpg: 4 },
  extra: { drafts, picks, visits: 5 },
  loans,
  ...over,
})

const keys = (out) => out.items.map((i) => i.key)

describe('assembleToday', () => {
  it('puts replies from the viewed book on the queue', () => {
    const rep = (id, business_id) => ({ id, contact_id: `c${id}`, business_id, name: id, email: 'x@y.com', at: iso('2026-12-16', '08:00:00'), subject: 's', why: 'w', sub: 'emailed 1 hour ago' })
    const replies = [rep('e1', 'bay'), rep('e2', 'mpg')]
    expect(keys(assembleToday(base({ replies })))).toEqual(expect.arrayContaining(['reply:e1', 'reply:e2']))
    const bay = keys(assembleToday(base({ biz: 'bay', replies })))
    expect(bay).toContain('reply:e1')
    expect(bay).not.toContain('reply:e2')
  })

  it('puts promoted Up Next rows on the queue, minus Not today skips', () => {
    const out = assembleToday(base())
    const r1 = out.items.find((i) => i.key === 'contact:r1')
    const o1 = out.items.find((i) => i.key === 'contact:o1')
    expect(r1.group).toBe('replied')
    expect(o1.group).toBe('overdue')
    expect(keys(out)).not.toContain('contact:s1')
  })

  it('drops calls for a flagged bad number and merges name/phone into quiet rows', () => {
    const out = assembleToday(base())
    expect(keys(out)).not.toContain('quiet:qb')
    const q1 = out.items.find((i) => i.key === 'quiet:q1')
    expect(q1).toMatchObject({ name: 'Quinn Quiet', phone: '5550000010', onlyIn: 'quiet' })
    expect(out.quiet.find((q) => q.contactId === 'q1')).toMatchObject({ name: 'Quinn Quiet', phone: '5550000010' })
  })

  it('on All shows both books: picks, hard dates, drafts and quiet deals', () => {
    const out = assembleToday(base())
    expect(keys(out)).toEqual(expect.arrayContaining(['pick:p1', 'draft:d1', 'draft:d2', 'quiet:q1', 'quiet:qm']))
    expect(out.hard.map((h) => h.loanId)).toEqual(['L1'])
    expect(out.loansById.get('L1').borrower_name).toBe('Lou Loan')
  })

  it('on MPG hides Bayway picks, hard dates, drafts and quiet deals', () => {
    const out = assembleToday(base({ biz: 'mpg' }))
    expect(keys(out)).not.toContain('pick:p1')
    expect(keys(out)).not.toContain('draft:d1')
    expect(keys(out)).not.toContain('quiet:q1')
    expect(keys(out)).toEqual(expect.arrayContaining(['draft:d2', 'quiet:qm']))
    expect(out.hard).toEqual([])
    expect(out.quiet.map((q) => q.contactId)).toEqual(['qm'])
  })

  it('on Bayway hides MPG drafts and quiet deals, keeps picks', () => {
    const out = assembleToday(base({ biz: 'bay' }))
    expect(keys(out)).toEqual(expect.arrayContaining(['pick:p1', 'draft:d1', 'quiet:q1']))
    expect(keys(out)).not.toContain('draft:d2')
    expect(keys(out)).not.toContain('quiet:qm')
  })

  it('numbers use daily_targets, and MPG done adds walk-in visits', () => {
    const out = assembleToday(base({ pq: { queue: upNext, signals, rules: { ...RULES, daily_targets: { bay: 20, mpg: 50 } } } }))
    expect(out.numbers).toEqual({ bay: { done: 3, target: 20 }, mpg: { done: 9, target: 50 } })
  })

  it('numbers fall back per business to 15 and 40 (daily_cap is not a target)', () => {
    const noTargets = { ...RULES, daily_targets: undefined, daily_cap: 12 }
    expect(assembleToday(base({ pq: { queue: upNext, signals, rules: noTargets } })).numbers).toEqual({ bay: { done: 3, target: 15 }, mpg: { done: 9, target: 40 } })
    const partial = { ...RULES, daily_targets: { bay: 18 } }
    expect(assembleToday(base({ pq: { queue: upNext, signals, rules: partial } })).numbers.mpg.target).toBe(40)
  })

  it("labels today's theme and tolerates empty inputs", () => {
    const out = assembleToday({ biz: 'all', now: NOW, pq: { queue: [], signals: [], rules: RULES } })
    expect(out.items).toEqual([])
    expect(out.lists.map((l) => l.key)).toEqual(['calls', 'files', 'partners'])
    expect(out.lead).toBeNull()
    expect(out.numbers.mpg.done).toBe(0)
    expect(typeof out.themeLabel).toBe('string')
  })
})

describe('null-business drafts', () => {
  const loose = { id: 'd0', business_id: null, bot: 'crm', draft_type: 'email', to_name: 'Nobody', created_at: iso('2026-12-16', '07:00:00') }
  it.each(['all', 'bay', 'mpg'])('shows on the %s view', (biz) => {
    const out = assembleToday(base({ biz, extra: { drafts: [loose], picks: [], visits: 0 } }))
    expect(keys(out)).toContain('draft:d0')
    expect(out.drafts.map((d) => d.id)).toEqual(['d0'])
  })
})

describe('countVisitPlaces', () => {
  it('counts prospect visits once per place and leaves contact visits out', () => {
    const touches = [
      { id: 't1', prospect_id: 'p1', contact_id: null, business_name: 'Cafe' },
      { id: 't2', prospect_id: 'p1', contact_id: null, business_name: 'Cafe' },
      { id: 't3', prospect_id: 'p2', contact_id: null, business_name: 'Deli' },
      { id: 't4', prospect_id: null, contact_id: 'c1', business_name: 'Zoho Shop' },
      // A prospect since deleted (prospect_id set null): its name stands in.
      { id: 't5', prospect_id: null, contact_id: null, business_name: 'Gone Bar ' },
      { id: 't6', prospect_id: null, contact_id: null, business_name: 'gone bar' },
    ]
    expect(countVisitPlaces(touches)).toBe(3)
  })
  it('is 0 for nothing', () => {
    expect(countVisitPlaces(null)).toBe(0)
    expect(countVisitPlaces([])).toBe(0)
  })
})
