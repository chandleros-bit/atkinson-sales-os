// The record page timeline (spec 2026-12-10 record page, "Timeline"). Emails
// and texts are bubbles (in / out), calls, notes and appointments are rows,
// stage changes are sync events (hidden unless asked). Tasks and Files tabs
// render their own components. Pure.
import { dueDayKey } from './tasks'

export const TABS = [
  { key: 'conversation', label: 'Conversation' },
  { key: 'notes', label: 'Notes' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'files', label: 'Files' },
]

const BUBBLE = new Set(['email', 'text'])
const LABEL = { call: 'Call', note: 'Note', appointment: 'Appointment', bot_note: 'Bot note', email: 'Email', text: 'Text' }

function ms(iso) {
  const t = iso ? new Date(iso).getTime() : NaN
  return Number.isNaN(t) ? null : t
}

// Local calendar day of an item. Date-only values (00:00Z) keep their date.
function dayOf(iso) {
  return ms(iso) == null ? null : dueDayKey(iso)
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
      text: a.notes || '',
      kind: BUBBLE.has(a.type) ? 'bubble' : 'row',
      dir: BUBBLE.has(a.type) ? (a.direction === 'inbound' ? 'in' : 'out') : null,
    })),
    ...(stageEvents || []).map((e) => ({
      id: `stage-${e.id}`,
      type: 'stage',
      label: 'Sync',
      at: e.at,
      day: dayOf(e.at),
      text: e.to_stage ? `Stage changed to ${e.to_stage}` : 'Stage cleared',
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
  if (tab === 'notes') return { items: list.filter((i) => i.type === 'note' || i.type === 'bot_note'), syncCount }
  if (tab === 'tasks' || tab === 'files') return { items: [], syncCount }
  return { items: showSync ? list : list.filter((i) => i.kind !== 'sync'), syncCount }
}
