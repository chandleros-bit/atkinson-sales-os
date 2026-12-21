import { describe, it, expect, vi } from 'vitest'

vi.mock('./supabase', () => ({ isDemoMode: true, supabase: {} }))
const { buildCheckOn, buildWaiting, parkedItems, checkOnIn } = await import('./leadDetails')
const { queueItems, visibleQueue } = await import('./todayQueue')

const now = new Date(2026, 11, 16, 10, 0) // Wed Dec 16, 2026
const parked = { name: 'Pat Example', phone: '555-0100', business_id: 'bay', stage_key: 'Nurture / Credit Repair', last_touch_at: '2026-10-01T15:00:00Z' }
const checkOn = (on, extra = {}) => ({ contact_id: 'c1', credit_repair_check_on: on, credit_repair_note: 'paying down cards', credit_repair_set_at: '2026-10-17T15:00:00Z', contacts: parked, ...extra })

describe('buildCheckOn', () => {
  it('defaults to 60 days out and keeps the note', () => {
    expect(checkOnIn(60, now)).toBe('2027-02-14')
    expect(buildCheckOn('c1', { date: '2027-02-14', note: '  cards  ' }, now)).toMatchObject({ contact_id: 'c1', business_id: 'bay', credit_repair_check_on: '2027-02-14', credit_repair_note: 'cards' })
  })
  it('needs a real date after today', () => {
    expect(() => buildCheckOn('c1', { date: '' }, now)).toThrow('Pick a check-on date')
    expect(() => buildCheckOn('c1', { date: '2027-02-30' }, now)).toThrow('Pick a check-on date')
    expect(() => buildCheckOn('c1', { date: '2026-12-16' }, now)).toThrow('after today')
  })
})

describe('buildWaiting', () => {
  it('needs a date after today and a reason', () => {
    expect(() => buildWaiting('c1', { date: '2027-01-05', reason: ' ' }, now)).toThrow('Say why')
    expect(buildWaiting('c1', { date: '2027-01-05', reason: 'lease ends' }, now)).toEqual({ contact_id: 'c1', until_date: '2027-01-05', reason: 'lease ends' })
  })
})

describe('parkedItems', () => {
  it('a check-on due today shows in Due today with how long ago it was set', () => {
    const [it] = parkedItems({ checkOns: [checkOn('2026-12-16')], now })
    expect(it).toMatchObject({ key: 'checkon:c1', group: 'today', list: 'credit_repair', why: 'Credit repair check-in (set 60 days ago) paying down cards' })
    expect(it.onlyIn).toBeUndefined()
  })
  it('a past one is overdue; a future one is only in the list', () => {
    expect(parkedItems({ checkOns: [checkOn('2026-12-10')], now })[0].group).toBe('overdue')
    const future = parkedItems({ checkOns: [checkOn('2027-01-15')], now })[0]
    expect(future).toMatchObject({ onlyIn: 'credit_repair', why: 'Check on Jan 15 · paying down cards' })
  })
  it('a touch on or after the date clears it, and so does leaving the parked stage', () => {
    const touched = checkOn('2026-12-10', { contacts: { ...parked, last_touch_at: '2026-12-11T15:00:00Z' } })
    expect(parkedItems({ checkOns: [touched], now })[0].onlyIn).toBe('credit_repair')
    const moved = checkOn('2026-12-10', { contacts: { ...parked, stage_key: 'Pre-Approved' } })
    expect(parkedItems({ checkOns: [moved], now })).toEqual([])
  })
  it('Waiting rows show only in the Waiting list', () => {
    const [w] = parkedItems({ waiting: [{ id: 's1', contact_id: 'c2', until_date: '2027-02-02', reason: 'lease ends', contacts: { ...parked, stage_key: 'Attempted' } }], now })
    expect(w).toMatchObject({ key: 'waiting:s1', onlyIn: 'waiting', why: 'Back Feb 2 · lease ends' })
  })
})

describe('Today lists', () => {
  const items = queueItems({
    parked: parkedItems({
      checkOns: [checkOn('2026-12-16'), checkOn('2027-01-15', { contact_id: 'c3' })],
      waiting: [{ id: 's1', contact_id: 'c2', until_date: '2027-02-02', reason: 'lease ends', contacts: parked }],
      now,
    }),
    now: now.getTime(),
  })
  const keys = (list) => visibleQueue(items, { list, now: now.getTime() }).map((i) => i.key)
  it('the main queue has only the due check-on', () => expect(keys(null)).toEqual(['checkon:c1']))
  it('Credit repair lists every dated lead, soonest first', () => expect(keys('credit_repair')).toEqual(['checkon:c1', 'checkon:c3']))
  it('Waiting lists the snoozed leads', () => expect(keys('waiting')).toEqual(['waiting:s1']))
})

describe('Waiting keeps them off the call list', () => {
  it('drops a cadence call for someone waiting, but not a reply', () => {
    const waiting = parkedItems({ waiting: [{ id: 's1', contact_id: 'c2', until_date: '2027-02-02', reason: 'lease ends', contacts: parked }], now })
    const lists = [{ key: 'calls', items: [{ id: 'c2', row: { name: 'Pat Example' }, dueAt: now.toISOString(), book: 'bay', label: 'Attempt 2' }] }]
    const replies = [{ id: 'r1', contact_id: 'c2', business_id: 'bay', name: 'Pat Example', at: now.toISOString() }]
    const without = queueItems({ lists, parked: waiting, now: now.getTime() }).map((i) => i.key)
    expect(without).toEqual(['waiting:s1'])
    const withReply = queueItems({ lists, replies, parked: waiting, now: now.getTime() }).map((i) => i.key)
    expect(withReply).toEqual(['reply:r1', 'waiting:s1'])
  })
})
