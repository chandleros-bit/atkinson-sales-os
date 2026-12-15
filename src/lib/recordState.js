// Small pure helpers behind the record page: the next-step card, the bot
// chip, the docs reminder text and the Move stage menu.
import { isCadenceStage } from './dialList'
import { overdueDays } from './priorityQueue'
import { dueDayKey } from './tasks'
import { cardHealth } from './cardHealth'
import { AGENT_LABEL } from './agentLabels'
import { STAGE_TARGETS } from '../../supabase/functions/_shared/bay-stages.ts'
import { MPG_STAGE_TARGETS } from '../../supabase/functions/_shared/mpg-stages.ts'

const DAY_MS = 86400000
const BOT_WINDOW_DAYS = 14

const first = (name) => String(name || '').trim().split(/\s+/)[0] || ''
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

// Same calendar-day label as the board (cardHealth dayLabel), so a date-only
// due like 2026-12-15T00:00:00+00:00 reads Dec 15 in any timezone.
function dayLabel(iso) {
  const [y, m, d] = dueDayKey(iso).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

const dueMs = (t) => {
  const ms = t.due_at ? Date.parse(t.due_at) : NaN
  return Number.isNaN(ms) ? Infinity : ms
}

// `tasks` must be OPEN tasks only (callers filter out completed ones).
// Parked stages (Nurture / Lost) still show an open task here, deliberately
// unlike the board, which hides it: on the record page a task you set is
// worth seeing.
// { kind: 'task', taskId, title, dueAt, overdue, label } | { kind: 'cadence', ... } | { kind: 'none', label }
export function nextStepFor({ tasks, stage, biz, now = Date.now() }) {
  const open = [...(tasks || [])].sort((a, b) => {
    const da = dueMs(a)
    const db = dueMs(b)
    if (da !== db) return da < db ? -1 : 1
    return String(a.id).localeCompare(String(b.id))
  })[0]
  if (open) {
    const late = open.due_at && !Number.isNaN(Date.parse(open.due_at)) ? overdueDays(open.due_at, now) : null
    const label = late == null ? 'No due date' : late > 0 ? `${plural(late, 'day')} overdue` : late === 0 ? 'Due today' : `Due ${dayLabel(open.due_at)}`
    return { kind: 'task', taskId: open.id, title: open.title, dueAt: open.due_at, overdue: late > 0 ? late : 0, label }
  }
  if (isCadenceStage(stage, biz)) return { kind: 'cadence', title: 'Next call attempt', label: 'On the call cadence' }
  return { kind: 'none', label: 'No next step' }
}

// drafts: this person's bot_drafts; only the last 14 days count.
// touchKnown=false (the touch read failed) gives a neutral state rather than
// claiming the bot is following up.
export function botState({ drafts, lastTouchAt, name, now = Date.now(), touchKnown = true }) {
  const times = (drafts || [])
    .map((d) => Date.parse(d.created_at))
    .filter((t) => !Number.isNaN(t) && t >= now - BOT_WINDOW_DAYS * DAY_MS)
  if (!times.length) return null
  if (!touchKnown) return { state: 'unknown', text: `Bot has drafts for ${first(name) || 'them'}` }
  const newest = Math.max(...times)
  const touch = lastTouchAt ? Date.parse(lastTouchAt) : NaN
  if (!Number.isNaN(touch) && touch > newest) return { state: 'paused', text: `Bot paused: you're talking to ${first(name) || 'them'}` }
  return { state: 'active', text: 'Bot is following up' }
}

const listAnd = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

export function docsReminderText(name, docs) {
  if (!docs?.length) return ''
  return `Hi ${first(name) || 'there'}, quick reminder on what I still need for your file: ${listAnd(docs)}. You can text photos back here or email them to me. Thanks.`
}

// Move stage menu. Lost needs a reason and stays on the board's Lost zone.
export function moveTargets(biz) {
  const list = biz === 'mpg' ? MPG_STAGE_TARGETS : STAGE_TARGETS
  return list.filter((t) => t.key !== 'lost').map((t) => ({ key: t.key, label: t.label }))
}

// The quiet and stuck pills for the header, from the board row and the real
// touches (v_contact_touches, merged into `signal` by useRecord). When the
// touch read failed, quiet is unknown: no pill, never "never touched".
// Quiet (red) wins over stuck (amber), as on the board.
export function recordHealth({ board, signal, rules, touchKnown, now = Date.now() }) {
  if (!board || !rules) return { quiet: null, stuck: null }
  const h = cardHealth({ ...board, ...(signal || {}) }, rules, now)
  return { quiet: touchKnown ? h.quiet : null, stuck: h.stuck }
}

// People on the deal: [{ key, role, name, contactId? }].
// name: the person's name as the header shows it (MPG; else Zoho's own fields).
export function peopleFor({ biz, loan, agents, raw, name }) {
  // A Zoho Lead is the merchant contact itself (First_Name/Last_Name, role in
  // Designation); Zoho has no separate business-owner field. So the merchant's
  // owner shows as the lead contact under their Designation ("Owner · Lee
  // Park"). raw.Owner is the Zoho record owner (us), never listed (owner,
  // 2026-12-14).
  if (biz === 'mpg') {
    const role = typeof raw?.Designation === 'string' ? raw.Designation.trim() : ''
    const who = name || raw?.Full_Name || [raw?.First_Name, raw?.Last_Name].filter(Boolean).join(' ')
    return [raw?.Company && { key: 'co', role: 'Business', name: raw.Company }, role && who && { key: 'contact', role, name: who }].filter(Boolean)
  }
  return [
    ...(agents || []).map((a) => ({ key: `a-${a.id}`, role: AGENT_LABEL[a.kind] || 'Agent', name: a.matched_name || a.name, contactId: a.matched_contact_id || null })),
    loan?.title_company && { key: 'title', role: 'Title company', name: loan.title_company },
    loan?.co_borrower_name && { key: 'co', role: 'Co-borrower', name: loan.co_borrower_name },
  ].filter(Boolean)
}
