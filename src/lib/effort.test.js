import { describe, it, expect } from 'vitest'
import { dailyPoints } from './points'
import { chartScale, effortByKind, effortDays, effortSummary, streakWeeks } from './effort'

const TODAY = '2026-12-16' // a Wednesday
const day = (total) => ({ total, buckets: { conversation: total, in_person: 0, social: 0, fitness: 0 } })
const days = new Map([['2026-12-16', day(20)], ['2026-12-15', day(110)], ['2026-12-14', day(50)], ['2026-12-13', day(8)], ['2026-12-01', day(400)]])

describe('effort days and summary', () => {
  it('lists every day, oldest first, today last', () => {
    const list = effortDays(days, TODAY, 7)
    expect(list.map((d) => d.day)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16'])
    expect(list.at(-1)).toMatchObject({ total: 20, today: true, met: false })
    expect(list[0].total).toBe(0)
  })
  it('averages finished workdays and keeps the best day inside the range', () => {
    // Thu 0, Fri 0, Mon 50, Tue 110
    expect(effortSummary(effortDays(days, TODAY, 7))).toEqual({ total: 188, average: 40, atGoal: 1, best: { day: '2026-12-15', total: 110 } })
    expect(effortSummary(effortDays(days, TODAY, 30)).best.total).toBe(400)
    expect(effortSummary(effortDays(new Map(), TODAY, 7))).toEqual({ total: 0, average: 0, atGoal: 0, best: null })
  })
})

describe('effortByKind', () => {
  const at = '2026-12-16T16:00:00Z'
  const activities = [
    { business_id: 'bay', type: 'call', direction: 'outbound', outcome: 'Interested', occurred_at: at },
    { business_id: 'bay', type: 'call', direction: 'outbound', outcome: 'No Answer', occurred_at: at },
    { business_id: 'bay', type: 'call', direction: 'outbound', outcome: 'Bad Number', occurred_at: at },
    { business_id: 'bay', type: 'text', direction: 'outbound', occurred_at: at },
    { business_id: 'mpg', type: 'text', direction: 'outbound', occurred_at: at },
    { business_id: 'bay', type: 'text', direction: 'outbound', occurred_at: '2026-12-01T16:00:00Z' },
  ]
  const logs = Array.from({ length: 3 }, () => ({ kind: 'workout', duration_band: 60, occurred_at: at }))
  it('groups by kind, most points first, and adds up to the chart', () => {
    const rows = effortByKind({ activities, logs }, '2026-12-10')
    expect(rows.map((r) => [r.label, r.count, r.points])).toEqual([
      ['Workout', 3, 16], ['Call: conversation', 1, 8], ['Text', 1, 2], ['Call: no answer', 1, 1], ['Call: bad number', 1, 0],
    ])
    expect(rows.reduce((s, r) => s + r.points, 0)).toBe(effortSummary(effortDays(dailyPoints({ activities, logs }), TODAY, 7)).total)
  })
})

describe('streakWeeks and chartScale', () => {
  it('lays the range out in Monday weeks', () => {
    const weeks = streakWeeks(effortDays(days, TODAY, 7))
    expect(weeks).toHaveLength(2)
    expect(weeks[0].map((c) => c.state)).toEqual(['blank', 'blank', 'blank', 'missed', 'missed', 'off', 'off'])
    expect(weeks[1].map((c) => c.state)).toEqual(['missed', 'met', 'today', 'blank', 'blank', 'blank', 'blank'])
  })
  it('keeps the goal line inside the chart', () => {
    expect(chartScale([{ total: 0 }])).toEqual({ top: 150, ticks: [0, 50, 100, 150] })
    expect(chartScale([{ total: 420 }]).ticks).toEqual([0, 100, 200, 300, 400, 500])
  })
})
