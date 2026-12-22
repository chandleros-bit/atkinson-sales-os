import { describe, it, expect } from 'vitest'
import { candidates, fillBlock, capacity, areaForDay, mixText, blockState, runningBlock, blockProgress, endedLine, blockEvent, blockRows, blockTitle } from './callBlocks'

const AT = new Date('2026-12-22T10:00:00').getTime() // a Tuesday
const NOW = new Date('2026-12-22T08:00:00').getTime()
const ago = (days) => new Date(AT - days * 86_400_000).toISOString()
const person = (id, o = {}) => ({ id, name: `P ${id}`, phone: '7135550100', personStage: 'Nurture', lastTouchAt: null, ...o })
const ids = (l) => l.map((i) => i.contactId)
const when = { at: AT, now: NOW }

describe('fill rules', () => {
  it('sizes a block at one call per 4 minutes and picks the weekday theme', () => {
    expect([30, 45, 60, 90].map(capacity)).toEqual([7, 11, 15, 22])
    expect([0, 1, 2, 3, 4, 5].map(areaForDay)).toEqual(['leads', 'referral_partners', 'loan_status_updates', 'past_clients', 'pre_approved', 'referral_partners'])
  })

  it('partners: starred, Top, Referring, Dream 20, others, prospects; longest without contact first; not touched in 14 days', () => {
    const p = (id, partner_stage, last, o = {}) => ({ contact_id: id, name: id, phone: '7135550101', partner_stage, last_touch_at: last, ...o })
    const partners = [
      p('pros1', 'prospect', ago(40)), p('pros2', 'prospect', null), p('dream', 'dream_20', ago(20)), p('ref', 'referring', ago(15)), p('class', 'attended_class', ago(90)),
      p('top', 'top_partner', ago(30)), p('recent', 'top_partner', ago(3)), p('star', 'prospect', ago(16), { is_starred: true }), p('gone', 'top_partner', null, { hidden: true }), p(null, 'top_partner', null),
    ]
    const got = candidates('referral_partners', { partners }, when)
    expect(ids(got)).toEqual(['star', 'top', 'ref', 'dream', 'class', 'pros2', 'pros1'])
    expect(got[1].reason).toBe('Top Partner · no contact in 30 days')
    expect(got[5].reason).toBe('Prospect · never contacted')
  })

  it("past clients: today's picks, anniversaries in 14 days, then 90 days without contact", () => {
    const closing = (id, d) => ({ id, name: id, business_id: 'bay', last_touch_at: null, closing: d })
    const src = {
      people: [person('pick'), person('anniv', { lastTouchAt: ago(5) }), person('old', { lastTouchAt: ago(200) }), person('older', { lastTouchAt: ago(400) }), person('fresh', { lastTouchAt: ago(30) }), person('lost', { personStage: 'Lost' }), person('nophone', { phone: null })],
      picks: [{ id: 'k1', contact_id: 'pick', ai_note: { headline: 'Rate is 2 points above market' } }],
      occasions: { closings: [closing('anniv', '2022-12-29'), closing('old', '2021-05-01'), closing('older', '2020-06-01'), closing('fresh', '2021-07-01'), closing('lost', '2021-07-01'), closing('nophone', '2021-07-01')] },
    }
    const got = candidates('past_clients', src, when)
    expect(ids(got)).toEqual(['pick', 'anniv', 'older', 'old'])
    expect(got[1].reason).toBe('4 years since closing on Dec 29')
    // Tomorrow's block doesn't use today's picks.
    expect(ids(candidates('past_clients', src, { at: AT + 86_400_000, now: NOW }))).not.toContain('pick')
  })

  it('leads: Bayway cadence calls only, never MPG or a parked lead', () => {
    const row = (id, o) => ({ id, business_id: 'bay', name: id, phone: '7135550102', stage: 'New Lead', tags: [], outbound_calls: 0, crm_created_at: ago(1.5), ...o })
    const dialRows = [row('a'), row('m', { business_id: 'mpg', stage: 'Not Contacted' }), row('cr', { stage: 'Nurture / Credit Repair', tags: ['credit repair'], stage_since: ago(60) })]
    const got = candidates('leads', { dialRows }, when)
    expect(ids(got)).toEqual(['a'])
    expect(got[0].reason).toBe('Attempt 1')
  })

  it('pre-approved and loan status use the weekday theme lists', () => {
    const row = (id, o) => ({ id, business_id: 'bay', name: id, phone: '7135550103', stage: 'Pre-Approved', tags: ['pre-approved'], outbound_calls: 1, last_outbound_call_at: ago(9), pre_approved_at: ago(21), ...o })
    const dialRows = [row('due'), row('recent', { last_outbound_call_at: ago(2) }), row('loan', { stage: 'Disclosed', tags: [] })]
    expect(candidates('pre_approved', { dialRows }, when)).toMatchObject([{ contactId: 'due', reason: 'Pre-approved 21 days · last call 9 days ago' }])
    expect(ids(candidates('loan_status_updates', { dialRows }, when))).toEqual(['loan'])
  })

  it('leaves out bad numbers, waiting, busy, snoozed, not-today and already called', () => {
    const partners = ['bad', 'wait', 'busy', 'snz', 'quietsnz', 'over', 'skip', 'ok'].map((id) => ({ contact_id: id, name: id, phone: '7', partner_stage: 'prospect' }))
    const until = (h) => new Date(AT + h * 3_600_000).toISOString()
    const src = {
      partners, badNumbers: new Set(['bad']), waiting: new Set(['wait']), busy: new Set(['busy']), skips: new Set(['skip']),
      snoozes: [{ item_key: 'contact:snz', until: until(24) }, { item_key: 'quiet:quietsnz', until: until(24) }, { item_key: 'contact:over', until: until(-1) }],
    }
    expect(ids(candidates('referral_partners', src, when))).toEqual(['ok', 'over'])
    // Not today is about today only.
    expect(ids(candidates('referral_partners', src, { at: AT + 86_400_000 * 2, now: NOW }))).toContain('skip')
    const called = { people: [person('c', { lastTouchAt: new Date(NOW).toISOString() })], picks: [{ id: 'k', contact_id: 'c' }], occasions: {} }
    expect(candidates('past_clients', called, when)).toEqual([])
  })

  it('shares the space, gives unused space away, and lists nobody twice', () => {
    const partners = [1, 2, 3, 4, 5, 6].map((n) => ({ contact_id: `p${n}`, name: `p${n}`, phone: '7', partner_stage: 'prospect' }))
    const picks = [{ id: 'k1', contact_id: 'c1', contacts: { name: 'c1', phone: '7' } }, { id: 'k2', contact_id: 'p1', contacts: { name: 'p1', phone: '7' } }]
    const src = { partners, picks, occasions: {} }
    const got = fillBlock(['past_clients', 'referral_partners'], src, { ...when, size: 5 })
    expect(new Set(ids(got)).size).toBe(5)
    expect(got.map((i) => i.area)).toEqual(['past_clients', 'referral_partners', 'referral_partners', 'referral_partners', 'referral_partners'])
    expect(mixText(got)).toBe('5 people · 1 past clients, 4 referral partners')
    expect(fillBlock([], src, { ...when, size: 5 })).toEqual([])
  })
})

describe('a saved block', () => {
  const item = (n, status = 'queued', o = {}) => ({ id: `i${n}`, contact_id: `c${n}`, position: n, status, focus_area: 'past_clients', reason: 'why', contact: { name: `C${n}`, phone: '7' }, ...o })
  const block = (o = {}) => ({ id: 'b', business_id: 'bay', starts_at: new Date(AT).toISOString(), duration_min: 60, focus_areas: ['past_clients'], status: 'planned', items: [item(1), item(2)], ...o })

  it('is planned, running, then over by the clock, when ended, or when everyone is handled', () => {
    expect(blockState(block(), AT - 1)).toBe('planned')
    expect(blockState(block(), AT)).toBe('running')
    expect(blockState(block(), AT + 3_600_000)).toBe('done')
    expect(blockState(block({ status: 'done' }), AT)).toBe('done')
    expect(blockState(block({ items: [item(1, 'done'), item(2, 'skipped')] }), AT)).toBe('done')
    expect(runningBlock([block({ id: 'early' }), block({ id: 'late', starts_at: new Date(AT + 60_000).toISOString() })], AT + 120_000).id).toBe('late')
  })

  it('counts progress and says how it ended', () => {
    const b = block({ items: [item(1, 'done', { outcome: 'talked' }), item(2, 'done', { outcome: 'voicemail' }), item(3, 'skipped'), item(4), item(5, 'removed')] })
    expect(blockProgress(b, AT)).toBe('3 / 4')
    expect(blockProgress(b, AT + 3_600_000)).toBe('Done · 2 calls · 1 talked · 1 not reached')
    expect(endedLine(b)).toBe('Call block ended: 2 calls, 1 talked. 1 not reached went back to your queue.')
    expect(blockTitle(b)).toBe('Call block · Past clients')
    expect(blockEvent(b, AT)).toMatchObject({ source_account: 'os-bay', status: 'scheduled', location: '3 / 4' })
  })

  it('gives Today its rows in order, on the cadence when the lead is, without flagged people', () => {
    const lead = { id: 'c1', business_id: 'bay', name: 'Lead', phone: '8', stage: 'Attempted', tags: [], outbound_calls: 2, first_outbound_call_at: ago(3), last_outbound_call_at: ago(2), crm_created_at: ago(4) }
    const rows = blockRows(block({ items: [item(2), item(1), item(3), item(4, 'done')] }), { dialRows: [lead], skips: new Set(['c3']) }, AT)
    expect(rows.map((r) => r.contactId)).toEqual(['c1', 'c2'])
    expect(rows[0].dial).toMatchObject({ kind: 'attempt', step: 3, hint: 'why' })
    expect(rows[1].dial).toMatchObject({ id: 'c2', kind: 'block', book: 'bay' })
  })
})
