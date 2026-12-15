// The record page timeline (spec 2026-12-10 record page, "Timeline"). Emails
// and texts are bubbles (in / out), calls, notes and appointments are rows,
// stage changes are sync events (hidden unless asked). Tasks and Files tabs
// render their own components. Pure.
import { dayKey } from './calendar'

export const TABS = [
  { key: 'conversation', label: 'Conversation' },
  { key: 'notes', label: 'Notes' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'files', label: 'Files' },
]

const BUBBLE = new Set(['email', 'text'])
// An email's text: FUB's bodyExcerpt, else Zoho's content, else the subject;
// tags stripped, whitespace folded, capped. Other types show their notes.
const ENTITY = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
export const emailText = (a) => {
  if (a.type !== 'email') return a.notes || ''
  const raw = a.excerpt || a.content || a.notes || ''
  return String(raw).replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?\/?>/gi, ' ').replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m, e) => ENTITY[e]).replace(/\s+/g, ' ').trim().slice(0, 600)
}
const LABEL = { call: 'Call', note: 'Note', appointment: 'Appointment', bot_note: 'Bot note', email: 'Email', text: 'Text' }

function ms(iso) {
  const t = iso ? new Date(iso).getTime() : NaN
  return Number.isNaN(t) ? null : t
}

// Local calendar day of an item. These are real instants (not CRM date-only
// values), so they are read in local time.
function dayOf(iso) {
  return ms(iso) == null ? null : dayKey(iso)
}

// contacts.stage_key holds the stage display name itself (person_stage for
// MPG, derive_stage() for Bay, e.g. "Pre-Approved"), so no label mapping.
function stageText(e) {
  if (!e.to_stage) return 'Stage cleared'
  if (!e.from_stage) return `Stage set to ${e.to_stage}`
  return `Moved from ${e.from_stage} to ${e.to_stage}`
}

// Drops a stage event that repeats the one just before it (same from/to
// within 60 seconds), keeping the first.
function dedupeStageEvents(events) {
  const asc = [...events].sort((a, b) => (ms(a.at) ?? 0) - (ms(b.at) ?? 0) || String(a.id).localeCompare(String(b.id), 'en', { numeric: true }))
  const out = []
  let prev = null
  for (const e of asc) {
    const same = prev && (prev.from_stage || null) === (e.from_stage || null) && (prev.to_stage || null) === (e.to_stage || null)
    const t = ms(e.at)
    const pt = prev ? ms(prev.at) : null
    if (same && t != null && pt != null && t - pt <= 60000) continue
    out.push(e)
    prev = e
  }
  return out
}

// Newest first by instant; missing/unparseable times last; ties by id desc.
function compare(a, b) {
  const ta = ms(a.at)
  const tb = ms(b.at)
  if (ta !== tb) {
    if (ta == null) return 1
    if (tb == null) return -1
    return tb - ta
  }
  const ia = a.id
  const ib = b.id
  if (typeof ia === 'number' && typeof ib === 'number') return ib - ia
  return String(ib).localeCompare(String(ia), 'en', { numeric: true })
}

export function timelineItems({ activities, stageEvents } = {}) {
  const items = [
    ...(activities || []).map((a) => ({
      id: a.id,
      type: a.type,
      label: LABEL[a.type] || a.type,
      at: a.occurred_at,
      day: dayOf(a.occurred_at),
      text: emailText(a),
      subject: a.type === 'email' && a.notes && a.notes !== emailText(a) ? a.notes : a.type === 'email' ? '' : null,
      kind: BUBBLE.has(a.type) ? 'bubble' : 'row',
      dir: BUBBLE.has(a.type) ? (a.direction === 'inbound' ? 'in' : a.direction === 'outbound' ? 'out' : null) : null,
    })),
    ...dedupeStageEvents(stageEvents || []).map((e) => ({
      id: `stage-${e.id}`,
      type: 'stage',
      label: 'Sync',
      at: e.at,
      day: dayOf(e.at),
      text: stageText(e),
      kind: 'sync',
      dir: null,
    })),
  ]
  return items.sort(compare)
}

// { items, syncCount } for the Conversation or Notes tab. Tasks and Files
// tabs render their own components, so they get no timeline items.
export function visibleItems(items, tab, showSync) {
  const list = items || []
  const syncCount = list.filter((i) => i.kind === 'sync').length
  // Appointments and bot notes stay in Conversation on purpose (bot notes are
  // notes, and also show on the Notes tab).
  if (tab === 'notes') return { items: list.filter((i) => i.type === 'note' || i.type === 'bot_note'), syncCount }
  if (tab === 'tasks' || tab === 'files') return { items: [], syncCount }
  return { items: showSync ? list : list.filter((i) => i.kind !== 'sync'), syncCount }
}
