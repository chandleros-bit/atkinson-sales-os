import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({ queries: [], found: null, updated: null, inserted: null }))
vi.mock('./supabase', () => {
  const builder = () => {
    const q = { ops: [] }
    db.queries.push(q)
    const kind = () => (q.ops.some((o) => o[0] === 'update') ? 'updated' : q.ops.some((o) => o[0] === 'insert') ? 'inserted' : 'found')
    const b = new Proxy({}, {
      get(_, name) {
        if (name === 'then') return (ok, bad) => Promise.resolve(db[kind()]).then(ok, bad)
        return (...args) => {
          q.ops.push([name, ...args])
          return b
        }
      },
    })
    return b
  }
  return { isDemoMode: false, supabase: { from: () => builder() } }
})
beforeEach(() => {
  db.queries.length = 0
})

import {
  buildEventRow,
  toCalendarEvent,
  crmNoteBody,
  eventWhenLabel,
  dueReminders,
  firedKey,
  defaultStartTime,
  startsIn,
  REMIND_GRACE_MIN,
  DEFAULT_REMIND_MIN,
  followUpEventRow,
  kindLabel,
  moveFollowUpEvent,
} from './contactEvents'
import { sourceToBiz } from './calendar'

// Local wall-clock instants, so tests read the same in any TZ.
const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi)
const NOW = local(2026, 10, 29, 9, 0) // Thu Oct 29 2026, 9:00 AM

describe('buildEventRow', () => {
  const form = {
    businessId: 'mpg',
    contactId: 'c1',
    kind: 'call',
    dayKey: '2026-10-30',
    time: '14:30',
    durationMin: 30,
    remindMin: 10,
    note: '  bring rates ',
  }

  it('turns the form into an insert row, reading the time as local', () => {
    expect(buildEventRow(form, NOW)).toEqual({
      business_id: 'mpg',
      contact_id: 'c1',
      kind: 'call',
      starts_at: local(2026, 10, 30, 14, 30).toISOString(),
      duration_min: 30,
      remind_min: 10,
      note: 'bring rates',
    })
  })

  it('keeps "no reminder" and an empty note as null', () => {
    const row = buildEventRow({ ...form, remindMin: null, note: '  ' }, NOW)
    expect(row.remind_min).toBe(null)
    expect(row.note).toBe(null)
  })

  it('rejects a missing contact, a bad kind, a bad time or a past start', () => {
    expect(() => buildEventRow({ ...form, contactId: null }, NOW)).toThrow(/contact/i)
    expect(() => buildEventRow({ ...form, businessId: 'x' }, NOW)).toThrow(/book/i)
    expect(() => buildEventRow({ ...form, kind: 'lunch' }, NOW)).toThrow(/call or meeting/i)
    expect(() => buildEventRow({ ...form, time: '25:00' }, NOW)).toThrow(/time/i)
    expect(() => buildEventRow({ ...form, dayKey: '' }, NOW)).toThrow(/date/i)
    expect(() => buildEventRow({ ...form, dayKey: '2026-10-29', time: '08:00' }, NOW)).toThrow(/past/i)
  })
})

describe('toCalendarEvent', () => {
  const row = {
    id: 'e1',
    business_id: 'mpg',
    contact_id: 'c1',
    kind: 'call',
    starts_at: local(2026, 10, 30, 14, 30).toISOString(),
    duration_min: 45,
    note: 'bring rates',
    status: 'scheduled',
    contacts: { name: 'Jane Doe' },
  }

  it('maps a row onto the calendar event shape', () => {
    expect(toCalendarEvent(row)).toEqual({
      id: 'os:e1',
      source_account: 'os-mpg',
      title: 'Call · Jane Doe',
      starts_at: row.starts_at,
      ends_at: local(2026, 10, 30, 15, 15).toISOString(),
      is_all_day: false,
      location: 'bring rates',
      os: true,
      kind: 'call',
      status: 'scheduled',
      contact_id: 'c1',
      contact_name: 'Jane Doe',
    })
  })

  it('names a meeting and falls back when the contact is gone', () => {
    const ev = toCalendarEvent({ ...row, business_id: 'bay', kind: 'meeting', contacts: null, note: null })
    expect(ev.title).toBe('Meeting · Contact')
    expect(ev.source_account).toBe('os-bay')
    expect(ev.location).toBe(null)
  })

  it('reads back as its book', () => {
    expect(sourceToBiz(toCalendarEvent(row).source_account)).toBe('mpg')
    expect(sourceToBiz('os-bay')).toBe('bay')
  })
})

describe('labels', () => {
  const iso = local(2026, 10, 30, 14, 30).toISOString()

  it('eventWhenLabel is weekday, month/day and time', () => {
    expect(eventWhenLabel(iso)).toBe('Fri 10/30 2:30 PM')
  })

  it('crmNoteBody says what was scheduled', () => {
    expect(crmNoteBody({ kind: 'call', starts_at: iso, duration_min: 30, note: 'bring rates' })).toBe(
      'Scheduled call Fri 10/30 2:30 PM · 30 min — bring rates',
    )
    expect(crmNoteBody({ kind: 'meeting', starts_at: iso, duration_min: 60, note: null })).toBe(
      'Scheduled meeting Fri 10/30 2:30 PM · 60 min',
    )
  })

  it('startsIn counts down and says now once it starts', () => {
    expect(startsIn(local(2026, 10, 29, 9, 10).toISOString(), NOW)).toBe('in 10 min')
    expect(startsIn(local(2026, 10, 29, 10, 30).toISOString(), NOW)).toBe('in 1h 30m')
    expect(startsIn(local(2026, 10, 29, 8, 58).toISOString(), NOW)).toBe('now')
  })

  it('defaultStartTime is the next half hour', () => {
    expect(defaultStartTime(local(2026, 10, 29, 9, 0))).toEqual({ dayKey: '2026-10-29', time: '09:30' })
    expect(defaultStartTime(local(2026, 10, 29, 9, 31))).toEqual({ dayKey: '2026-10-29', time: '10:00' })
    expect(defaultStartTime(local(2026, 10, 29, 23, 45))).toEqual({ dayKey: '2026-10-30', time: '00:00' })
  })
})

describe('dueReminders', () => {
  const start = local(2026, 10, 29, 9, 30)
  const ev = { id: 'e1', status: 'scheduled', starts_at: start.toISOString(), remind_min: 10, reminded_at: null }
  const at = (h, mi) => local(2026, 10, 29, h, mi).getTime()

  it('opens remind_min before the start and closes the grace minutes after', () => {
    expect(dueReminders([ev], at(9, 19))).toEqual([])
    expect(dueReminders([ev], at(9, 20))).toEqual([ev])
    expect(dueReminders([ev], at(9, 30 + REMIND_GRACE_MIN - 1))).toEqual([ev])
    expect(dueReminders([ev], at(9, 30 + REMIND_GRACE_MIN))).toEqual([])
  })

  it('skips no-reminder, already-reminded, already-fired and non-scheduled events', () => {
    const now = at(9, 25)
    expect(dueReminders([{ ...ev, remind_min: null }], now)).toEqual([])
    expect(dueReminders([{ ...ev, reminded_at: '2026-10-29T13:20:00Z' }], now)).toEqual([])
    expect(dueReminders([ev], now, new Set(['e1']))).toEqual([])
    expect(dueReminders([{ ...ev, status: 'canceled' }], now)).toEqual([])
  })

  it('a fired reminder is keyed by id and start, so a moved event reminds again', () => {
    const now = at(9, 25)
    expect(firedKey(ev)).toBe(`e1@${ev.starts_at}`)
    expect(dueReminders([ev], now, new Set([firedKey(ev)]))).toEqual([])
    // Moved from 9:00 to 9:30: the 9:00 key does not cover the new time.
    const old = { ...ev, starts_at: local(2026, 10, 29, 9, 0).toISOString() }
    expect(dueReminders([ev], now, new Set([firedKey(old)]))).toEqual([ev])
    // A plain id stored before keys had a start still counts as fired.
    expect(dueReminders([ev], now, new Set(['e1']))).toEqual([])
  })

  it('a zero-minute reminder fires at the start', () => {
    expect(dueReminders([{ ...ev, remind_min: 0 }], at(9, 29))).toEqual([])
    expect(dueReminders([{ ...ev, remind_min: 0 }], at(9, 30))).toHaveLength(1)
  })
})

describe('followUpEventRow', () => {
  const fields = { businessId: 'bay', contactId: 'c1', dayKey: '2026-10-29', title: 'Follow up: Jo' }

  it('is null without a time: the follow-up stays off the Calendar', () => {
    expect(followUpEventRow({ ...fields, time: '' }, NOW)).toBe(null)
  })

  it('builds a 15-minute follow_up row at that time, with the default reminder', () => {
    expect(followUpEventRow({ ...fields, time: '14:30' }, NOW)).toEqual({
      business_id: 'bay',
      contact_id: 'c1',
      kind: 'follow_up',
      starts_at: local(2026, 10, 29, 14, 30).toISOString(),
      duration_min: 15,
      remind_min: DEFAULT_REMIND_MIN,
      note: 'Follow up: Jo',
    })
  })

  it('rejects a time already past', () => {
    expect(() => followUpEventRow({ ...fields, time: '08:00' }, NOW)).toThrow(/past/i)
  })

  it('shows on the Calendar as a timed Follow-up', () => {
    const row = { ...followUpEventRow({ ...fields, time: '14:30' }, NOW), id: 'e9', status: 'scheduled', contacts: { name: 'Jo Ramirez' } }
    const ev = toCalendarEvent(row)
    expect(ev).toMatchObject({ title: 'Follow-up · Jo Ramirez', is_all_day: false, kind: 'follow_up', os: true })
    expect(new Date(ev.ends_at) - new Date(ev.starts_at)).toBe(15 * 60000)
    expect(kindLabel('follow_up')).toBe('Follow-up')
    expect(kindLabel('call')).toBe('Call')
  })
})

// ---- moveFollowUpEvent (owner answer 7, 2026-12-14) ----------------------------
// A fake supabase: records each query's ops; reads answer with `found`, updates
// with `updated`, inserts with `inserted`.
describe('moveFollowUpEvent', () => {
  // The task was due Tue Dec 15 (local); he is moving it to Thu Dec 17, 10 AM.
  const NOW_D = local(2026, 12, 14, 9, 0)
  const DUE = local(2026, 12, 15, 0, 0).toISOString()
  const iso = (d, h) => local(2026, 12, d, h, 0).toISOString()
  const row = { business_id: 'bay', contact_id: 'c1', kind: 'follow_up', starts_at: iso(17, 10), duration_min: 15, remind_min: 10, note: 'Lock call' }
  const opts = { dueAt: DUE, now: NOW_D }
  const updatedId = () => db.queries.flatMap((q) => (q.ops.some((o) => o[0] === 'update') ? q.ops.filter((o) => o[0] === 'eq' && o[1] === 'id') : [])).map((o) => o[2])

  it('moves the task\'s existing calendar entry instead of adding a second', async () => {
    db.found = { data: [{ id: 'e1', starts_at: iso(15, 14) }], error: null }
    db.updated = { data: [{ id: 'e1', starts_at: row.starts_at }], error: null }
    const res = await moveFollowUpEvent(row, opts)
    expect(res).toMatchObject({ moved: true, error: null })
    const [find, upd] = db.queries
    expect(find.ops).toEqual(expect.arrayContaining([
      ['eq', 'contact_id', 'c1'], ['eq', 'kind', 'follow_up'], ['eq', 'status', 'scheduled'], ['eq', 'note', 'Lock call'],
      ['gte', 'starts_at', local(2026, 12, 15).toISOString()], ['order', 'starts_at', { ascending: true }],
    ]))
    expect(upd.ops).toContainEqual(['update', { starts_at: row.starts_at, duration_min: 15, remind_min: 10, reminded_at: null }])
    expect(upd.ops).toContainEqual(['eq', 'id', 'e1'])
    expect(db.queries.some((q) => q.ops.some((o) => o[0] === 'insert'))).toBe(false)
  })

  it('with duplicate titles, moves the entry on the task\'s due day, not a later one', async () => {
    db.found = { data: [{ id: 'later', starts_at: iso(16, 9) }, { id: 'mine', starts_at: iso(15, 14) }], error: null }
    db.updated = { data: [{ id: 'mine' }], error: null }
    await moveFollowUpEvent(row, opts)
    expect(updatedId()).toEqual(['mine'])
  })

  it('with none on the due day, moves the earliest one after it', async () => {
    db.found = { data: [{ id: 'b', starts_at: iso(18, 9) }, { id: 'a', starts_at: iso(16, 9) }], error: null }
    db.updated = { data: [{ id: 'a' }], error: null }
    await moveFollowUpEvent(row, opts)
    expect(updatedId()).toEqual(['a'])
  })

  it('never rewrites a stale entry from before the due day', async () => {
    db.found = { data: [{ id: 'stale', starts_at: iso(10, 9) }], error: null }
    db.inserted = { data: { id: 'new' }, error: null }
    const res = await moveFollowUpEvent(row, opts)
    expect(res).toMatchObject({ moved: false, data: { id: 'new' } })
    expect(updatedId()).toEqual([])
  })

  it('with no due date, only entries from today on count', async () => {
    db.found = { data: [], error: null }
    db.inserted = { data: { id: 'new' }, error: null }
    await moveFollowUpEvent(row, { now: NOW_D })
    expect(db.queries[0].ops).toContainEqual(['gte', 'starts_at', local(2026, 12, 14).toISOString()])
  })

  it('with no entry for that task, inserts one as before', async () => {
    db.found = { data: [], error: null }
    db.inserted = { data: { id: 'new' }, error: null }
    const res = await moveFollowUpEvent(row, opts)
    expect(res).toMatchObject({ moved: false, error: null, data: { id: 'new' } })
    expect(db.queries.flatMap((q) => q.ops).filter((o) => o[0] === 'update')).toHaveLength(0)
    expect(db.queries.at(-1).ops).toContainEqual(['insert', row])
  })

  it('an update that changes no row (RLS: own rows only) falls back to an insert', async () => {
    db.found = { data: [{ id: 'e1', starts_at: iso(15, 14) }], error: null }
    db.updated = { data: [], error: null }
    db.inserted = { data: { id: 'new' }, error: null }
    expect(await moveFollowUpEvent(row, opts)).toMatchObject({ moved: false, data: { id: 'new' } })
  })

  it('a real update error is returned, with no insert', async () => {
    db.found = { data: [{ id: 'e1', starts_at: iso(15, 14) }], error: null }
    db.updated = { data: null, error: { message: 'row-level security' } }
    db.inserted = { data: { id: 'new' }, error: null }
    const res = await moveFollowUpEvent(row, opts)
    expect(res).toMatchObject({ moved: false, data: null, error: { message: 'row-level security' } })
    expect(db.queries.some((q) => q.ops.some((o) => o[0] === 'insert'))).toBe(false)
  })

  it('a failed lookup or a blank title inserts', async () => {
    db.found = { data: null, error: { message: 'boom' } }
    db.inserted = { data: { id: 'new' }, error: null }
    expect(await moveFollowUpEvent(row, opts)).toMatchObject({ moved: false })
    db.queries.length = 0
    expect(await moveFollowUpEvent({ ...row, note: null }, opts)).toMatchObject({ moved: false })
    expect(db.queries).toHaveLength(1)
  })
})
