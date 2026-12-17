// Pipeline card health: is this lead moving? Pure, no React, no I/O.
// Spec: docs/superpowers/specs/2026-10-19-tier1-pipeline-flow-design.md (1, 2)
//
// Days are the rep's local calendar days, via the same helpers Up Next uses,
// so a red card on the board and an Up Next row always agree.
import { dueDayKey } from './tasks'
import { calendarDaysSince, overdueDays, stuckDaysFor } from './priorityQueue'
import { isLostStage } from './pipeline'
import { sortByAttention } from './overview'
import { isCadenceStage } from './dialList'
import { quietFor } from './quiet'
import { TEMPERATURES, TEMP_LABEL, coldButActive } from './leadRatings'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// Parked (Nurture / Credit Repair) and lost leads aren't expected to move.
const isParked = (row) => /nurture/i.test(row.stage || '') || isLostStage(row.stage)

function dayLabel(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

// The lead's next step, from its oldest open task. A lead on the call
// cadence with no task has the next attempt as its next step.
// { state: 'overdue' | 'today' | 'scheduled' | 'none' | 'cadence' | 'parked', text }
export function nextStep(row, now = Date.now()) {
  if (isParked(row)) return { state: 'parked', text: '' }
  if (!(row.open_task_count > 0)) {
    return isCadenceStage(row.stage, row.business_id) ? { state: 'cadence', text: 'Call cadence' } : { state: 'none', text: 'No next step' }
  }
  if (!row.oldest_open_due_at) return { state: 'scheduled', text: 'Task open · no date' }
  const late = overdueDays(row.oldest_open_due_at, now)
  if (late >= 1) return { state: 'overdue', text: `Follow-up ${plural(late, 'day')} overdue` }
  if (late === 0) return { state: 'today', text: 'Due today' }
  return { state: 'scheduled', text: `Next: ${dayLabel(dueDayKey(row.oldest_open_due_at))}` }
}

// { days, text } once the lead has sat in its stage for the stage's limit.
// Unknown stage dates (stage predates tracking, 0029) are never stuck, and
// neither is a lead on the call cadence (the cadence decides when it moves).
export function stuckFor(row, rules, now = Date.now()) {
  if (isParked(row) || isCadenceStage(row.stage, row.business_id)) return null
  const limit = stuckDaysFor(row.stage, rules)
  const days = calendarDaysSince(row.stage_since, now)
  if (limit == null || days == null || days < limit) return null
  return { days, text: `${days}d in ${row.stage}` }
}

// The first column of each book, where a new lead's next step is the first call.
export const SPEED_STAGES = new Set(['New Lead', 'Not Contacted'])

export function formatElapsed(minutes) {
  if (minutes < 60) return `${minutes}m`
  if (minutes < 48 * 60) {
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return m ? `${h}h ${m}m` : `${h}h`
  }
  return `${Math.floor(minutes / 1440)}d`
}

// Speed-to-lead: wall-clock time since the lead arrived, until the first
// outbound call. Same window as Up Next's "New, not yet called" bucket.
// { minutes, late, text } or null.
export function speedToLead(row, rules, now = Date.now()) {
  if (!SPEED_STAGES.has(row.stage) || row.last_outbound_call_at || !row.crm_created_at) return null
  const created = new Date(row.crm_created_at).getTime()
  if (Number.isNaN(created)) return null
  if (calendarDaysSince(row.crm_created_at, now) > rules.new_lead_days) return null
  const minutes = Math.max(0, Math.floor((now - created) / 60000))
  return { minutes, late: minutes >= rules.speed_to_lead_minutes, text: `${formatElapsed(minutes)} · not called` }
}

export function cardHealth(row, rules, now = Date.now()) {
  return {
    next: nextStep(row, now),
    stuck: stuckFor(row, rules, now),
    quiet: quietFor(row, rules, now),
    speed: speedToLead(row, rules, now),
    temp: TEMPERATURES.includes(row.temperature) ? row.temperature : null,
    coldActive: coldButActive(row.rating),
  }
}

// The card's health as pills: { key, tone, text, late? }. key is the
// data-health value; tone is neg (act now), warn (today), pos (on track) or
// neutral. Speed-to-lead stands in for the next step on a new, uncalled lead.
const TEMP_TONE = { hot: 'neg', warm: 'warn', cold: 'neutral' }
// Next-step colors (spec 2026-12-10): late red, due today green, nothing
// scheduled amber (the deals likeliest to slip), future grey.
const NEXT_TONE = { overdue: 'neg', today: 'pos', none: 'warn', scheduled: 'neutral', cadence: 'neutral' }
export function healthPills(h) {
  if (!h) return []
  const pills = []
  if (h.temp) pills.push({ key: 'temp', tone: TEMP_TONE[h.temp], text: TEMP_LABEL[h.temp] })
  if (h.speed) pills.push({ key: 'speed', tone: h.speed.late ? 'neg' : 'neutral', text: h.speed.text, late: h.speed.late })
  else if (h.next.state !== 'parked') pills.push({ key: h.next.state, tone: NEXT_TONE[h.next.state], text: h.next.text })
  if (h.quiet) pills.push({ key: 'quiet', tone: 'neg', text: h.quiet.text })
  else if (h.stuck) pills.push({ key: 'stuck', tone: 'warn', text: h.stuck.text })
  if (h.coldActive) pills.push({ key: 'cold_active', tone: 'warn', text: 'Cold, but active' })
  return pills
}

// Smaller sorts first (spec 2026-12-10): uncalled new leads (late, then
// fresh), then overdue, due today, nothing scheduled, then the future
// (scheduled or on the call cadence). Quiet tints the card; it doesn't move it.
const NEXT_RANK = { overdue: 0, today: 1, none: 2, scheduled: 3, cadence: 3, parked: 5 }
export function healthRank(h) {
  if (h.speed) return h.speed.late ? -2 : -1
  return NEXT_RANK[h.next.state]
}

// Board order inside a column. Ties keep the old oldest-touch-first order
// (Array.prototype.sort is stable).
export function sortByHealth(cards, rules, now = Date.now()) {
  const rank = new Map(cards.map((r) => [r, healthRank(cardHealth(r, rules, now))]))
  return sortByAttention(cards).sort((a, b) => rank.get(a) - rank.get(b))
}

// "4 overdue · 2 quiet" for a column header; '' when nothing needs saying.
export function columnSummary(cards, rules, now = Date.now()) {
  let overdue = 0
  let quiet = 0
  for (const r of cards) {
    const h = cardHealth(r, rules, now)
    if (h.next.state === 'overdue') overdue += 1
    if (h.quiet) quiet += 1
  }
  return [overdue && `${overdue} overdue`, quiet && `${quiet} quiet`].filter(Boolean).join(' · ')
}

// How many new, uncalled leads are past speed_to_lead_minutes (any book).
export function lateLeadCount(rows, rules, now = Date.now()) {
  return (rows || []).filter((r) => speedToLead(r, rules, now)?.late).length
}

export const APP_TITLE = 'Atkinson Sales OS'
export function titleFor(late) {
  if (!late) return APP_TITLE
  return `(${late}) New lead${late === 1 ? '' : 's'} waiting · ${APP_TITLE}`
}

// A column's health mix for the bar under its header: how many cards need
// you now (overdue, a late uncalled lead, gone quiet), have nothing booked
// or sit stuck, or are on track. Parked cards count nowhere. loansOnly: an
// Arive column shows no next step, so only quiet counts against it.
export function healthMix(cards, rules, now = Date.now(), { loansOnly = false } = {}) {
  const mix = { neg: 0, warn: 0, pos: 0 }
  for (const r of cards || []) {
    const h = cardHealth(r, rules, now)
    if (loansOnly) {
      mix[h.quiet ? 'neg' : 'pos'] += 1
      continue
    }
    if (h.next.state === 'parked' && !h.speed) continue
    if (h.quiet || h.speed?.late || h.next.state === 'overdue') mix.neg += 1
    else if (h.stuck || h.next.state === 'none') mix.warn += 1
    else mix.pos += 1
  }
  return mix
}

export function mixLabel(mix) {
  return [
    mix.neg && `${mix.neg} need${mix.neg === 1 ? 's' : ''} you`,
    mix.warn && `${mix.warn} with nothing booked or stuck`,
    mix.pos && `${mix.pos} on track`,
  ]
    .filter(Boolean)
    .join(' · ')
}
