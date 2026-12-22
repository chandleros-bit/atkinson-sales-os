// Goals (Updog specs M2; specs/updog/03-workflows.md section 2): a target for
// one Bayway number over a day, a week (Monday to Sunday) or a month, in
// Central time. Pure. Nothing here stores a count: progress is worked out from
// the same rows as points, plus the Arive loans.
import { centralDay, dailyPoints, isBusinessDay, scoreActivity, scoreLog } from './points'
import { isScenario } from './loans'

// source: activity (calls, texts, logs) | loans (a date on the loan) |
// milestones (loan_milestones, filled by an Arive report with milestone dates).
export const GOAL_METRICS = [
  { key: 'points', label: 'Points', source: 'activity', suggest: { daily: 100, weekly: 500, monthly: 2000 } },
  { key: 'calls', label: 'Calls made', source: 'activity', suggest: { daily: 12, weekly: 60, monthly: 240 } },
  { key: 'conversations', label: 'Conversations', source: 'activity', suggest: { daily: 4, weekly: 20, monthly: 80 } },
  { key: 'meetings_set', label: 'Meetings set', source: 'activity', suggest: { daily: 1, weekly: 4, monthly: 16 } },
  { key: 'in_person', label: 'In-person meetings and events', source: 'activity', suggest: { daily: 1, weekly: 3, monthly: 12 } },
  { key: 'applications', label: 'Applications', source: 'loans', field: 'application_on', suggest: { daily: 1, weekly: 2, monthly: 8 } },
  { key: 'credit_pulls', label: 'Credit pulls', source: 'milestones', milestone: 'credit_pulled', suggest: { daily: 1, weekly: 2, monthly: 8 } },
  { key: 'preapprovals', label: 'Pre-approvals', source: 'milestones', milestone: 'preapproved', suggest: { daily: 1, weekly: 2, monthly: 6 } },
  { key: 'locks', label: 'Rate locks', source: 'milestones', milestone: 'locked', suggest: { daily: 1, weekly: 1, monthly: 4 } },
  { key: 'fundings', label: 'Funded loans', source: 'loans', field: 'funded_on', suggest: { daily: 1, weekly: 1, monthly: 4 } },
  { key: 'funded_volume', label: 'Funded volume', source: 'loans', field: 'funded_on', unit: 'currency', suggest: { daily: 300000, weekly: 300000, monthly: 1500000 } },
]
const METRIC = new Map(GOAL_METRICS.map((m) => [m.key, m]))
export const metricOf = (key) => METRIC.get(key) || null
export const CADENCES = [
  { key: 'daily', label: 'Daily', now: 'today', per: 'a day' },
  { key: 'weekly', label: 'Weekly', now: 'this week', per: 'a week' },
  { key: 'monthly', label: 'Monthly', now: 'this month', per: 'a month' },
]
export const cadenceOf = (key) => CADENCES.find((c) => c.key === key) || CADENCES[1]

export const addDays = (key, n) => {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// The period today falls in: { from, to }, both days included.
export function periodFor(cadence, today) {
  if (cadence === 'daily') return { from: today, to: today }
  if (cadence === 'weekly') {
    const from = addDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7))
    return { from, to: addDays(from, 6) }
  }
  const [y, m] = today.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${today.slice(0, 8)}01`, to: `${today.slice(0, 8)}${last}` }
}

export function workdaysIn(from, to) {
  let n = 0
  for (let d = from; d <= to; d = addDays(d, 1)) if (isBusinessDay(d)) n += 1
  return n
}

// What a goal counted between from and to (Central days, both included).
// sources: { activities, logs, loans, milestones }.
export function goalDone(metricKey, sources, { from, to }) {
  const m = metricOf(metricKey)
  if (!m) return 0
  const inside = (day) => !!day && day >= from && day <= to
  if (m.source === 'activity') {
    const activities = (sources.activities || []).filter((a) => a.occurred_at && inside(centralDay(a.occurred_at)))
    const logs = (sources.logs || []).filter((l) => l.occurred_at && inside(centralDay(l.occurred_at)))
    if (m.key === 'points') return [...dailyPoints({ activities, logs }).values()].reduce((s, d) => s + d.total, 0)
    if (m.key === 'in_person') return logs.filter((l) => scoreLog(l)?.bucket === 'in_person').length
    const calls = activities.map((a) => ({ a, s: scoreActivity(a) })).filter((x) => x.s?.kind === 'phone')
    if (m.key === 'calls') return calls.filter((x) => x.a.direction === 'outbound').length
    // A call that set a meeting was a conversation too.
    if (m.key === 'conversations') return calls.filter((x) => ['conversation', 'meeting_scheduled'].includes(x.s.outcome)).length
    return calls.filter((x) => x.s.outcome === 'meeting_scheduled').length
  }
  // Bayway files only, and never a scenario (the Reports rule).
  const loans = (sources.loans || []).filter((l) => (l.business_id ?? 'bay') === 'bay' && !isScenario(l))
  if (m.source === 'loans') {
    const hit = loans.filter((l) => inside(l[m.field] && String(l[m.field]).slice(0, 10)))
    return m.unit === 'currency' ? hit.reduce((s, l) => s + Number(l.amount || 0), 0) : hit.length
  }
  const ids = new Set(loans.map((l) => l.id))
  return (sources.milestones || []).filter((x) => x.milestone_key === m.milestone && ids.has(x.loan_id) && inside(centralDay(x.reached_at))).length
}

// Loan numbers with no dates to count from yet: no loan carries this date, or no
// milestones are imported. A 0 there would be a gap in the data, not a slow month.
const noDates = (m, { loans, milestones }) =>
  m?.source === 'milestones' ? !(milestones || []).length : m?.source === 'loans' && !(loans || []).some((l) => l[m.field])

// goal { metric, cadence, target } -> what the ring shows.
//   status  hit | pace | behind
//   perDay  needed on each workday left (today included), null once hit
//   waiting nothing to count from yet (no such dates imported from Arive)
// Pace is by workday and only looks at finished days, so Monday morning is
// never "behind", and a daily goal is on pace until its day is over.
export function goalProgress(goal, sources, today) {
  const m = metricOf(goal.metric)
  const period = periodFor(goal.cadence, today)
  const target = Number(goal.target)
  const done = goalDone(goal.metric, sources, period)
  const total = workdaysIn(period.from, period.to)
  const finished = period.from < today ? workdaysIn(period.from, addDays(today, -1)) : 0
  const expected = total ? (target * finished) / total : 0
  const status = done >= target ? 'hit' : done >= expected ? 'pace' : 'behind'
  const daysLeft = Math.max(1, workdaysIn(today, period.to))
  return {
    ...goal, target, done, status, period,
    label: m?.label ?? goal.metric,
    unit: m?.unit ?? 'count',
    pct: Math.min(100, Math.floor((done / target) * 100)),
    perDay: status === 'hit' ? null : Math.ceil((target - done) / daysLeft),
    waiting: noDates(m, sources),
  }
}

// The goal form -> a row. Throws a plain-words message when something is off.
export function buildGoal({ metric, cadence, target }) {
  const m = metricOf(metric)
  if (!m) throw new Error('Pick what to count')
  if (!CADENCES.some((c) => c.key === cadence)) throw new Error('Pick daily, weekly or monthly')
  const n = Number(String(target ?? '').replace(/[$,\s]/g, ''))
  if (!Number.isFinite(n) || n < 1) throw new Error('The target has to be 1 or more')
  if (n > 1_000_000_000) throw new Error('That target is too big')
  if (!Number.isInteger(n)) throw new Error('The target has to be a whole number')
  return { metric, cadence, target: n }
}
