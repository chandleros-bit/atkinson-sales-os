import { describe, it, expect } from 'vitest'
import { greetingFor, dateLineFor, upNext, dueTasks, openTodayLabel } from './homeDigest'

describe('greetingFor', () => {
  it('uses the hour in Central time', () => {
    expect(greetingFor(new Date('2026-12-20T15:00:00Z'))).toBe('Good morning') // 9am CST
    expect(greetingFor(new Date('2026-12-20T20:00:00Z'))).toBe('Good afternoon') // 2pm
    expect(greetingFor(new Date('2026-12-21T01:00:00Z'))).toBe('Good evening') // 7pm
  })
  it('names the day in Central time', () => {
    expect(dateLineFor(new Date('2026-12-21T03:00:00Z'))).toBe('Sunday, December 20')
  })
})

describe('upNext', () => {
  const now = new Date('2026-12-20T18:00:00Z').getTime()
  const ev = (id, start, end, o = {}) => ({ id, starts_at: start, ends_at: end, ...o })
  it('lists events not yet over, soonest first, then all-day ones', () => {
    const rows = [
      ev('late', '2026-12-20T22:00:00Z', '2026-12-20T23:00:00Z'),
      ev('over', '2026-12-20T14:00:00Z', '2026-12-20T15:00:00Z'),
      ev('now', '2026-12-20T17:30:00Z', '2026-12-20T18:30:00Z'),
      ev('day', '2026-12-20T00:00:00Z', null, { is_all_day: true }),
      ev('soon', '2026-12-20T19:00:00Z', '2026-12-20T19:30:00Z'),
      ev('done', '2026-12-20T20:00:00Z', null, { status: 'done' }),
    ]
    expect(upNext(rows, now).map((e) => e.id)).toEqual(['now', 'soon', 'late'])
    expect(upNext(rows, now, 5).map((e) => e.id)).toEqual(['now', 'soon', 'late', 'day'])
    expect(upNext([], now)).toEqual([])
  })
})

describe('dueTasks', () => {
  it('keeps tasks due today or before, oldest first, with the total', () => {
    const now = new Date(2026, 11, 20, 14, 0).getTime()
    const rows = [
      { id: 'a', due_at: new Date(2026, 11, 20, 9, 0).toISOString() },
      { id: 'b', due_at: '2026-12-01' },
      { id: 'c', due_at: new Date(2026, 11, 21, 9, 0).toISOString() },
      { id: 'd', due_at: null },
      { id: 'e', due_at: '2026-12-15' },
      { id: 'f', due_at: '2026-12-20' },
    ]
    const out = dueTasks(rows, now)
    expect(out.total).toBe(4)
    expect(out.rows.map((r) => r.id)).toEqual(['b', 'e', 'f'])
  })
})

describe('openTodayLabel', () => {
  it('shows what is left', () => {
    expect(openTodayLabel(4)).toBe('Open Today · 4 left')
    expect(openTodayLabel(0)).toBe('Open Today')
  })
})
