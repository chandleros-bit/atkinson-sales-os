// Points, the daily ring and the streak (Updog specs Release 1 #8; 02 §6,
// 03 §2). Pure. Sources: Bayway calls and texts from `activities` (FUB-synced,
// and mirrored right away when logged in Sales OS) and `activity_logs`.
// MPG scores nothing. Dialer calls are pushed to the CRM and come back as
// activities, so they are not read separately (that would count them twice).

export const DAILY_GOAL = 100
export const FITNESS_CAP = 16

export const BUCKETS = [
  { key: 'conversation', label: 'Conversation', color: 'var(--bay)' },
  { key: 'in_person', label: 'In person', color: 'var(--chrome)' },
  { key: 'social', label: 'Social', color: 'var(--warn-ink)' },
  { key: 'fitness', label: 'Fitness', color: 'var(--mpg)' },
]

// What can be logged by hand (activity_logs.kind). contact: needs a person.
export const LOG_KINDS = [
  { key: 'face_to_face', label: 'Face-to-face', bucket: 'in_person', points: 12, contact: true },
  { key: 'event_self_hosted', label: 'Hosted event', bucket: 'in_person', points: 20, contact: false },
  { key: 'event_partner_hosted', label: 'Partner event', bucket: 'in_person', points: 10, contact: true },
  { key: 'open_house_sponsored', label: 'Sponsored open house', bucket: 'in_person', points: 20, contact: true },
  { key: 'open_house_stop_by', label: 'Open house stop-by', bucket: 'in_person', points: 10, contact: true },
  { key: 'thank_you_card', label: 'Thank-you card', bucket: 'conversation', points: 4, contact: true },
  { key: 'social_post', label: 'Social post', bucket: 'social', points: 4, contact: false },
  { key: 'social_dm', label: 'Social DM', bucket: 'social', points: 2, contact: true },
  { key: 'workout', label: 'Workout', bucket: 'fitness', points: null, contact: false },
]
const LOG_KIND = new Map(LOG_KINDS.map((k) => [k.key, k]))
export const WORKOUT_POINTS = { 30: 4, 45: 6, 60: 8 }
export const PLATFORMS = ['facebook', 'instagram', 'linkedin', 'tiktok']

// FUB call outcome -> scoring outcome. Meeting set arrives with Release 1 #9.
const CALL_OUTCOME = {
  'no answer': 'no_answer', 'left message': 'no_answer', busy: 'no_answer',
  interested: 'conversation', 'not interested': 'conversation', talked: 'conversation',
  'meeting set': 'meeting_scheduled',
  'bad number': 'bad_number',
}
const CALL_POINTS = { no_answer: 1, conversation: 8, meeting_scheduled: 10, bad_number: 0 }

const TZ = 'America/Chicago'
const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
// The Central day of an instant: "2026-12-20".
export const centralDay = (at) => DAY_FMT.format(at instanceof Date ? at : new Date(at))

// activities row (business_id, type, direction, outcome) -> a score or null.
export function scoreActivity(a) {
  if (!a || a.business_id !== 'bay') return null
  if (a.type === 'text') return { bucket: 'conversation', kind: 'text', outcome: null, points: 2 }
  if (a.type !== 'call') return null
  const raw = String(a.outcome ?? '').trim().toLowerCase()
  // An inbound call with no outcome was answered.
  // Meeting set logs to FUB as Interested with the note starting "Meeting set".
  const met = /^meeting set\b/i.test(String(a.notes ?? '').trim())
  const outcome = met ? 'meeting_scheduled' : CALL_OUTCOME[raw] || (!raw && a.direction === 'inbound' ? 'conversation' : 'no_answer')
  return { bucket: 'conversation', kind: 'phone', outcome, points: CALL_POINTS[outcome] }
}

// activity_logs row -> a score or null.
export function scoreLog(l) {
  if (!l || (l.business_id ?? 'bay') !== 'bay') return null
  const k = LOG_KIND.get(l.kind)
  if (!k) return null
  const points = l.kind === 'workout' ? WORKOUT_POINTS[l.duration_band] ?? 0 : k.points
  return { bucket: k.bucket, kind: l.kind, outcome: null, points }
}

// Points a log of this kind would earn (the form's live "+12 pts").
export const pointsPreview = (kind, durationBand) => (kind ? scoreLog({ kind, duration_band: durationBand })?.points ?? 0 : 0)

const emptyDay = () => ({ total: 0, buckets: { conversation: 0, in_person: 0, social: 0, fitness: 0 } })

// -> Map(day -> { total, buckets }), fitness capped at 16 a day.
export function dailyPoints({ activities = [], logs = [] }) {
  const days = new Map()
  const add = (at, s) => {
    if (!s || !at) return
    const d = centralDay(at)
    if (!days.has(d)) days.set(d, emptyDay())
    days.get(d).buckets[s.bucket] += s.points
  }
  for (const a of activities) add(a.occurred_at, scoreActivity(a))
  for (const l of logs) add(l.occurred_at, scoreLog(l))
  for (const day of days.values()) {
    day.buckets.fitness = Math.min(day.buckets.fitness, FITNESS_CAP)
    day.total = Object.values(day.buckets).reduce((s, n) => s + n, 0)
  }
  return days
}

// ---- Business days ---------------------------------------------------------

const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const weekday = (key) => new Date(`${key}T12:00:00Z`).getUTCDay()
const nthWeekday = (y, m, wd, n) => {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  return ymd(y, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7)
}
const lastWeekday = (y, m, wd) => {
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const last = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay()
  return ymd(y, m, lastDay - ((last - wd + 7) % 7))
}
// A fixed-date holiday on a Sunday is observed Monday; on a Saturday the
// Federal Reserve doesn't move it (banks are open the Friday before).
const fixed = (y, m, d) => {
  const key = ymd(y, m, d)
  return weekday(key) === 0 ? ymd(y, m, d + 1) : key
}

const holidayCache = new Map()
// The 11 Federal Reserve bank holidays for a year.
export function bankHolidays(y) {
  if (!holidayCache.has(y)) {
    holidayCache.set(y, new Set([
      fixed(y, 1, 1), nthWeekday(y, 1, 1, 3), nthWeekday(y, 2, 1, 3), lastWeekday(y, 5, 1),
      fixed(y, 6, 19), fixed(y, 7, 4), nthWeekday(y, 9, 1, 1), nthWeekday(y, 10, 1, 2),
      fixed(y, 11, 11), nthWeekday(y, 11, 4, 4), fixed(y, 12, 25),
    ]))
  }
  return holidayCache.get(y)
}

export function isBusinessDay(key) {
  const wd = weekday(key)
  return wd !== 0 && wd !== 6 && !bankHolidays(Number(key.slice(0, 4))).has(key)
}

const prevDay = (key) => {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

// ---- Streak ----------------------------------------------------------------

// Days in a row at the goal, counting back from today. A weekend or bank
// holiday below the goal doesn't break it (one at the goal still counts), and
// today doesn't break it until the day is over.
export function streakFor(days, today, goal = DAILY_GOAL) {
  const met = (d) => (days.get(d)?.total ?? 0) >= goal
  let n = met(today) ? 1 : 0
  let d = prevDay(today)
  for (let i = 0; i < 800; i++, d = prevDay(d)) {
    if (met(d)) n += 1
    else if (isBusinessDay(d)) break
  }
  return n
}

// The last n workdays, oldest first: { day, met, today }.
export function recentWorkdays(days, today, n = 7, goal = DAILY_GOAL) {
  const out = []
  for (let d = today, i = 0; out.length < n && i < 60; d = prevDay(d), i++) {
    if (isBusinessDay(d)) out.unshift({ day: d, met: (days.get(d)?.total ?? 0) >= goal, today: d === today })
  }
  return out
}

// The best day: { total, day } or null.
export function personalBest(days) {
  let best = null
  for (const [day, v] of days) if (v.total > 0 && (!best || v.total > best.total)) best = { total: v.total, day }
  return best
}
