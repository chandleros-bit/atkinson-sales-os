// Reports > Effort (Updog specs M2, 04-screens/12-goals-points.md): where the
// points came from over the last 7, 30 or 90 days. Pure.
import { DAILY_GOAL, FITNESS_CAP, LOG_KINDS, centralDay, isBusinessDay, scoreActivity, scoreLog } from './points'
import { addDays, periodFor } from './goals'

export const RANGES = [7, 30, 90]
const EMPTY = { total: 0, buckets: { conversation: 0, in_person: 0, social: 0, fitness: 0 } }

// The last n days, oldest first, today last: { day, total, buckets, workday, met, today }.
export function effortDays(days, today, n) {
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - n + 1)
    const v = days.get(day) ?? EMPTY
    return { day, total: v.total, buckets: v.buckets, workday: isBusinessDay(day), met: v.total >= DAILY_GOAL, today: day === today }
  })
}

// { total, average, atGoal, workdays, best }. The average is over finished
// workdays, so a half-done today doesn't pull it down.
export function effortSummary(list) {
  const finished = list.filter((d) => d.workday && !d.today)
  const best = list.reduce((b, d) => (d.total > (b?.total ?? 0) ? d : b), null)
  return {
    total: list.reduce((s, d) => s + d.total, 0),
    average: finished.length ? Math.round(finished.reduce((s, d) => s + d.total, 0) / finished.length) : null,
    atGoal: list.filter((d) => d.met).length,
    best: best ? { day: best.day, total: best.total } : null,
  }
}

const CALL_ROW = {
  conversation: 'Call: conversation', meeting_scheduled: 'Call: meeting set',
  no_answer: 'Call: no answer', bad_number: 'Call: bad number',
}
const LOG_LABEL = new Map(LOG_KINDS.map((k) => [k.key, k.label]))

// Points by kind since a Central day, most points first:
// { key, label, bucket, count, points }. Workouts carry the daily fitness cap,
// so the table adds up to the chart.
export function effortByKind({ activities = [], logs = [] }, from) {
  const rows = new Map()
  const fitness = new Map()
  const add = (at, s, key, label) => {
    if (!s || !at) return
    const day = centralDay(at)
    if (day < from) return
    let points = s.points
    if (s.bucket === 'fitness') {
      const used = fitness.get(day) || 0
      points = Math.min(points, FITNESS_CAP - used)
      fitness.set(day, used + points)
    }
    const row = rows.get(key) || { key, label, bucket: s.bucket, count: 0, points: 0 }
    row.count += 1
    row.points += points
    rows.set(key, row)
  }
  for (const a of activities) {
    const s = scoreActivity(a)
    if (s) add(a.occurred_at, s, s.outcome || s.kind, s.outcome ? CALL_ROW[s.outcome] : 'Text')
  }
  for (const l of logs) add(l.occurred_at, scoreLog(l), l.kind, LOG_LABEL.get(l.kind))
  return [...rows.values()].sort((a, b) => b.points - a.points || b.count - a.count || a.label.localeCompare(b.label))
}

// The streak calendar: Monday-to-Sunday weeks covering the range, oldest
// first. state: met | missed | off (weekend or bank holiday) | today | blank
// (outside the range).
export function streakWeeks(list) {
  if (!list.length) return []
  const by = new Map(list.map((d) => [d.day, d]))
  const weeks = []
  const last = list[list.length - 1].day
  for (let monday = periodFor('weekly', list[0].day).from; monday <= last; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i)
      const d = by.get(day)
      if (!d) return { day, state: 'blank', total: 0 }
      return { day, total: d.total, state: d.met ? 'met' : d.today ? 'today' : d.workday ? 'missed' : 'off' }
    }))
  }
  return weeks
}

// The chart's top and gridlines: always clear of the 100 line.
export function chartScale(list) {
  const max = Math.max(DAILY_GOAL + 20, ...list.map((d) => d.total))
  const step = max > 300 ? 100 : 50
  const top = Math.ceil(max / step) * step
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step) }
}
