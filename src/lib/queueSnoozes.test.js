import { describe, it, expect, vi, beforeEach } from 'vitest'

const writes = []
const saved = []
const mock = { demo: false, failTable: null, failWorkItem: false, rows: [] }
vi.mock('./supabase', () => ({
  get isDemoMode() {
    return mock.demo
  },
  get supabase() {
    if (mock.demo) return null
    return {
      from: (table) => ({
        upsert: async (row, opts) => {
          writes.push({ table, row, opts })
          return { error: mock.failTable === table ? new Error(`${table} failed`) : null }
        },
        select: () => ({
          order: () => ({
            range: async () => (mock.failTable === `read:${table}` ? { data: null, error: new Error('read failed') } : { data: mock.rows, error: null }),
          }),
        }),
      }),
    }
  },
}))
vi.mock('./workItems', () => ({
  saveWorkItem: async (item, patch) => {
    saved.push({ item, patch })
    return { error: mock.failWorkItem ? new Error('work item failed') : null }
  },
}))

const { SNOOZE_CHOICES, loadSnoozes, snoozeUntil, isSnoozed, snoozeTag, sideWrites, snoozeItem } = await import('./snooze')

// Thu 2026-12-10, 09:00 local.
const THU = new Date('2026-12-10T09:00:00')
const FRI = new Date('2026-12-11T16:00:00')
const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

beforeEach(() => {
  writes.length = 0
  saved.length = 0
  mock.demo = false
  mock.failTable = null
  mock.failWorkItem = false
  mock.rows = []
})

describe('snoozeUntil', () => {
  it('Later today is 3 hours out', () => {
    expect(local(snoozeUntil('later', THU))).toBe('2026-12-10 12:00')
  })
  it('Tomorrow morning is 9 AM the next business day', () => {
    expect(local(snoozeUntil('tomorrow', THU))).toBe('2026-12-11 09:00')
    expect(local(snoozeUntil('tomorrow', FRI))).toBe('2026-12-14 09:00')
  })
  it('Tomorrow morning from a Saturday or Sunday lands on Monday', () => {
    expect(local(snoozeUntil('tomorrow', new Date('2026-12-12T10:00:00')))).toBe('2026-12-14 09:00')
    expect(local(snoozeUntil('tomorrow', new Date('2026-12-13T10:00:00')))).toBe('2026-12-14 09:00')
  })
  it('Next week is Monday 9 AM', () => {
    expect(local(snoozeUntil('next_week', THU))).toBe('2026-12-14 09:00')
    expect(local(snoozeUntil('next_week', new Date('2026-12-14T08:00:00')))).toBe('2026-12-21 09:00')
  })
  it('Pick a date is 9 AM that day, even a weekend', () => {
    expect(local(snoozeUntil('pick', THU, '2026-12-22'))).toBe('2026-12-22 09:00')
    expect(local(snoozeUntil('pick', THU, '2026-12-19'))).toBe('2026-12-19 09:00')
    expect(() => snoozeUntil('pick', THU)).toThrow('Pick a date')
  })
  it('Next week from a Saturday or Sunday is the next Monday 9 AM', () => {
    expect(local(snoozeUntil('next_week', new Date('2026-12-12T10:00:00')))).toBe('2026-12-14 09:00')
    expect(local(snoozeUntil('next_week', new Date('2026-12-13T10:00:00')))).toBe('2026-12-14 09:00')
  })
  it('Pick a date refuses a malformed, non-real or past day', () => {
    expect(() => snoozeUntil('pick', THU, '12/22/2026')).toThrow('Pick a date from today on')
    expect(() => snoozeUntil('pick', THU, '2026-02-30')).toThrow('Pick a date from today on')
    expect(() => snoozeUntil('pick', THU, '2026-12-09')).toThrow('Pick a date from today on')
    expect(local(snoozeUntil('pick', THU, '2026-12-10'))).toBe('2026-12-10 09:00')
  })
  it('an unknown choice throws', () => {
    expect(() => snoozeUntil('bogus', THU)).toThrow('Unknown snooze')
  })
  it('lists the four choices in order', () => {
    expect(SNOOZE_CHOICES.map((c) => c.label)).toEqual(['Later today', 'Tomorrow morning', 'Next week', 'Pick a date'])
  })
})

describe('isSnoozed and the tag', () => {
  it('a row hides its item until then', () => {
    expect(isSnoozed({ until: '2026-12-10T18:00:00Z' }, new Date('2026-12-10T17:00:00Z').getTime())).toBe(true)
    expect(isSnoozed({ until: '2026-12-10T18:00:00Z' }, new Date('2026-12-10T19:00:00Z').getTime())).toBe(false)
    expect(isSnoozed(null)).toBe(false)
  })
  it('shows "snoozed 3x" from the third time', () => {
    expect(snoozeTag(2)).toBeNull()
    expect(snoozeTag(3)).toBe('snoozed 3x')
  })
})

describe('sideWrites', () => {
  const until = snoozeUntil('tomorrow', THU)
  it('a call to another day also writes dial_skips (comes back that day)', () => {
    expect(sideWrites({ key: 'contact:c1', kind: 'call', contactId: 'c1' }, until, THU)).toEqual({ dialSkip: '2026-12-11' })
  })
  it('a quiet deal or a past-client pick writes no dial skip', () => {
    expect(sideWrites({ key: 'quiet:c1', kind: 'call', contactId: 'c1' }, until, THU)).toEqual({})
    expect(sideWrites({ key: 'pick:p1', kind: 'call', contactId: 'c1' }, until, THU)).toEqual({})
  })
  it('a file to another day parks the work item until then', () => {
    expect(sideWrites({ kind: 'file', src: { key: 'estimate:c1' } }, until, THU)).toEqual({ workItem: { status: 'waiting', check_back_on: '2026-12-11' } })
  })
  it('a file snoozed Later today writes nothing else', () => {
    expect(sideWrites({ kind: 'file', src: { key: 'estimate:c1' } }, snoozeUntil('later', THU), THU)).toEqual({})
  })
  it('Later today writes nothing else', () => {
    expect(sideWrites({ key: 'contact:c1', kind: 'call', contactId: 'c1' }, snoozeUntil('later', THU), THU)).toEqual({})
  })
})

describe('snoozeItem', () => {
  it('writes the snooze with the count, then the side write', async () => {
    const res = await snoozeItem({ key: 'contact:c1', kind: 'call', contactId: 'c1' }, 'tomorrow', { current: { count: 2 }, now: THU })
    expect(res.count).toBe(3)
    expect(res.error).toBeUndefined()
    expect(writes[0]).toMatchObject({ table: 'queue_snoozes', row: { item_key: 'contact:c1', count: 3 }, opts: { onConflict: 'user_id,item_key' } })
    expect(writes[1]).toMatchObject({ table: 'dial_skips', row: { contact_id: 'c1', until_date: '2026-12-11' }, opts: { onConflict: 'user_id,contact_id' } })
  })
  it('files go through saveWorkItem', async () => {
    await snoozeItem({ key: 'estimate:c1', kind: 'file', src: { key: 'estimate:c1' } }, 'next_week', { now: THU })
    expect(saved[0].patch).toEqual({ status: 'waiting', check_back_on: '2026-12-14' })
  })
  it('does not crash or write in demo mode', async () => {
    mock.demo = true
    const res = await snoozeItem({ key: 'contact:c1', kind: 'call', contactId: 'c1' }, 'tomorrow', { current: { count: 1 }, now: THU })
    expect(res.count).toBe(2)
    expect(local(res.until)).toBe('2026-12-11 09:00')
    expect(res.error).toBeUndefined()
    expect(writes).toEqual([])
    expect(saved).toEqual([])
  })
  it('a bad pick returns { error } and writes nothing', async () => {
    const res = await snoozeItem({ key: 'contact:c1', kind: 'call', contactId: 'c1' }, 'pick', { picked: '2026-12-01', now: THU })
    expect(res.error).toBeInstanceOf(Error)
    expect(res.until).toBeUndefined()
    expect(writes).toEqual([])
    expect(saved).toEqual([])
  })
  it('returns only the error when the snooze row itself fails', async () => {
    mock.failTable = 'queue_snoozes'
    const res = await snoozeItem({ key: 'contact:c1', kind: 'call', contactId: 'c1' }, 'tomorrow', { now: THU })
    expect(res.error).toBeTruthy()
    expect(writes.map((w) => w.table)).toEqual(['queue_snoozes'])
  })
  it('surfaces a dial_skips error alongside until and count', async () => {
    mock.failTable = 'dial_skips'
    const res = await snoozeItem({ key: 'contact:c1', kind: 'call', contactId: 'c1' }, 'tomorrow', { now: THU })
    expect(res.count).toBe(1)
    expect(res.until).toBeInstanceOf(Date)
    expect(res.error).toBeTruthy()
  })
  it('surfaces a saveWorkItem error alongside until and count', async () => {
    mock.failWorkItem = true
    const res = await snoozeItem({ key: 'estimate:c1', kind: 'file', src: { key: 'estimate:c1' } }, 'next_week', { now: THU })
    expect(res.count).toBe(1)
    expect(res.error).toBeTruthy()
  })
})

describe('loadSnoozes', () => {
  it('returns the rows, [] in demo mode, and throws on a read error', async () => {
    mock.rows = [{ item_key: 'contact:c1', until: '2026-12-11T14:00:00Z', count: 1 }]
    expect(await loadSnoozes()).toEqual(mock.rows)
    mock.demo = true
    expect(await loadSnoozes()).toEqual([])
    mock.demo = false
    mock.failTable = 'read:queue_snoozes'
    await expect(loadSnoozes()).rejects.toThrow('read failed')
  })
})
