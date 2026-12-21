// Home (Updog specs Release 1 #7, 04-screens/00-home.md): the header's
// greeting and date, and the daily digest's Up next and Open tasks. Pure.
import { dayKey } from './calendar'
import { dueDayKey } from './tasks'

const TZ = 'America/Chicago'

// "Good morning" / "Good afternoon" / "Good evening", by the hour in Central.
export function greetingFor(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ }).format(now))
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

// "Sunday, December 20", in Central.
export const dateLineFor = (now = new Date()) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: TZ }).format(now)

// Today's timed events that haven't ended yet, soonest first, then the day's
// all-day events. -> up to n.
export function upNext(events, now = Date.now(), n = 3) {
  const t = typeof now === 'number' ? now : now.getTime()
  const live = (events || []).filter((e) => e.starts_at && e.status !== 'done')
  const timed = live
    .filter((e) => !e.is_all_day && new Date(e.ends_at || e.starts_at).getTime() > t)
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
  const allDay = live.filter((e) => e.is_all_day)
  return [...timed, ...allDay].slice(0, n)
}

// Open tasks due today or overdue, by calendar day (a task due at 9am is still
// due today at 2pm), oldest first. -> { rows: up to n, total }.
export function dueTasks(rows, now = Date.now(), n = 3) {
  const t = typeof now === 'number' ? now : now.getTime()
  const today = dayKey(new Date(t).toISOString())
  const due = (rows || [])
    .filter((r) => r.due_at && dueDayKey(r.due_at) <= today)
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at))
  return { rows: due.slice(0, n), total: due.length }
}

// The Open Today button: "Open Today · 4 left", or plain when the queue is clear.
export const openTodayLabel = (left) => (left > 0 ? `Open Today · ${left} left` : 'Open Today')
