// Call blocks (Updog specs M3, 03-workflows.md section 3): who fills a block,
// and what state it is in. Pure: callBlocksData.js loads and saves. Bayway only.
//
// The fill rules are the LO's (2026-12-21):
//   leads                the call cadence, as Today orders it
//   loan status updates  the Tuesday theme list
//   pre-approved         the Thursday theme list
//   referral partners    starred, Top Partner, Referring, Dream 20, the other
//                        stages, then prospects; longest without contact first
//   past clients         today's picks, then closing anniversaries in the next
//                        14 days, then no contact in 90 days, longest first
// Left out: no phone, a bad number, snoozed, waiting, already called that day,
// or on another block that day. Everything is judged as of the block's start.
import { buildDialList, dialItem } from './dialList'
import { themeItem } from './dialThemes'
import { withRatings } from './leadRatings'
import { upcomingOccasions, occasionDetail, peopleFrom } from './occasions'
import { localDateKey } from './crmActions'
import { isSnoozed } from './snooze'

const DAY = 86_400_000
const MIN = 60_000

// The focus areas, in the order the sheet shows them.
export const AREAS = [
  { key: 'leads', label: 'Leads' },
  { key: 'pre_approved', label: 'Pre-approved' },
  { key: 'loan_status_updates', label: 'Loan status updates' },
  { key: 'past_clients', label: 'Past clients' },
  { key: 'referral_partners', label: 'Referral partners' },
]
const LABEL = Object.fromEntries(AREAS.map((a) => [a.key, a.label]))
export const areaLabel = (key) => LABEL[key] || 'Added by you'
const WEEKDAY_AREA = { 1: 'referral_partners', 2: 'loan_status_updates', 3: 'past_clients', 4: 'pre_approved', 5: 'referral_partners' }
export const areaForDay = (weekday) => WEEKDAY_AREA[weekday] || 'leads'

export const LENGTHS = [30, 45, 60, 90]
const MIN_PER_CALL = 4
export const capacity = (durationMin) => Math.max(1, Math.floor(durationMin / MIN_PER_CALL))

// A partner touched in this many days isn't due (the Friday theme's rhythm).
export const PARTNER_GAP_DAYS = 14
export const PAST_CLIENT_GAP_DAYS = 90
const ANNIVERSARY_DAYS = 14

const ms = (v) => {
  const t = v ? new Date(v).getTime() : NaN
  return Number.isFinite(t) ? t : null
}
const dayOf = (t) => localDateKey(new Date(t))
const daysAgo = (t, at) => Math.floor((at - t) / DAY)
const touchText = (t, at) => (t == null ? 'Never contacted' : `No contact in ${daysAgo(t, at)} days`)
const longestFirst = (a, b) => (a.last ?? 0) - (b.last ?? 0) || String(a.name).localeCompare(String(b.name))

const PARTNER_RANK = { top_partner: 1, referring: 2, dream_20: 3, one_to_one: 4, attended_class: 4, invited: 4 }
const partnerRank = (p) => (p.is_starred ? 0 : PARTNER_RANK[p.partner_stage] ?? 5)
const PARTNER_WORD = ['Starred partner', 'Top Partner', 'Referring partner', 'Dream 20', 'Partner', 'Prospect']

// src: { people: [{ id, name, phone, personStage, lastTouchAt }], dialRows, ratings,
//   partners, picks (today's pending), occasions (loadOccasionSources()),
//   skips, badNumbers, waiting, busy (Sets of contact ids), snoozes }
// -> [{ contactId, name, phone, area, reason }] due for that area, best first.
export function candidates(area, src, { at, now = Date.now() }) {
  const people = new Map((src.people || []).map((p) => [p.id, p]))
  const rowById = new Map((src.dialRows || []).map((r) => [r.id, r]))
  const snoozed = new Map((src.snoozes || []).map((s) => [s.item_key, s]))
  const today = dayOf(at) === dayOf(now)
  const has = (set, id) => !!set?.has?.(id)
  const calledToday = (id) => {
    const t = rowById.has(id) ? ms(rowById.get(id).last_outbound_call_at) : ms(people.get(id)?.lastTouchAt)
    return today && t != null && dayOf(t) === dayOf(at)
  }
  const out = (id, extraKey) =>
    has(src.badNumbers, id) || has(src.waiting, id) || has(src.busy, id) || (today && has(src.skips, id)) || calledToday(id) ||
    [`contact:${id}`, `quiet:${id}`, extraKey].some((k) => k && isSnoozed(snoozed.get(k), at))

  const list = []
  const seen = new Set()
  const add = (id, reason, { name, phone, extraKey } = {}) => {
    const p = people.get(id)
    const tel = p?.phone || phone
    if (!id || !tel || seen.has(id) || out(id, extraKey)) return
    seen.add(id)
    list.push({ contactId: id, name: p?.name || name || '(no name)', phone: tel, area, reason })
  }

  if (area === 'leads') {
    const { dueNow, laterToday } = buildDialList(withRatings(src.dialRows || [], src.ratings || new Map()), { now: at, inBook: (b) => b === 'bay' })
    for (const i of [...dueNow, ...laterToday]) {
      if (i.kind !== 'attempt' && i.kind !== 'move_nurture') continue
      add(i.id, [i.kind === 'attempt' ? i.label : 'Last try', i.hint].filter(Boolean).join(' · '), i.row)
    }
  }
  if (area === 'loan_status_updates' || area === 'pre_approved') {
    const kind = area === 'pre_approved' ? 'pre_approved' : 'loan_status'
    const endOfDay = new Date(at).setHours(23, 59, 59, 999)
    const due = (src.dialRows || []).map((r) => themeItem(r, at)).filter((i) => i?.kind === kind && i.dueAt <= endOfDay)
    for (const i of due.sort((a, b) => a.dueAt - b.dueAt)) {
      const since = kind === 'pre_approved' ? ms(i.row.pre_approved_at) : null
      add(i.id, since == null ? `${i.label} · ${i.hint}` : `Pre-approved ${daysAgo(since, at)} days · ${i.row.last_outbound_call_at ? `last call ${daysAgo(ms(i.row.last_outbound_call_at), at)} days ago` : 'never called'}`, i.row)
    }
  }
  if (area === 'referral_partners') {
    const due = (src.partners || [])
      .filter((p) => p.contact_id && !p.hidden)
      .map((p) => ({ id: p.contact_id, name: p.name, phone: p.phone, rank: partnerRank(p), last: ms(p.last_touch_at) }))
      .filter((p) => p.last == null || at - p.last >= PARTNER_GAP_DAYS * DAY)
      .sort((a, b) => a.rank - b.rank || longestFirst(a, b))
    for (const p of due) add(p.id, `${PARTNER_WORD[p.rank]} · ${touchText(p.last, at).toLowerCase()}`, p)
  }
  if (area === 'past_clients') {
    if (today) {
      for (const p of src.picks || []) add(p.contact_id, p.ai_note?.headline || "Today's past client pick", { name: p.contacts?.name, phone: p.contacts?.phone, extraKey: `pick:${p.id}` })
    }
    const lost = (id) => people.get(id)?.personStage === 'Lost'
    for (const o of upcomingOccasions(src.occasions, { now: at, days: ANNIVERSARY_DAYS })) {
      if (o.kind !== 'anniversary' || lost(o.contactId)) continue
      const on = new Date(`${o.on}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      add(o.contactId, `${occasionDetail(o)} on ${on}`, o)
    }
    const rest = [...peopleFrom(src.occasions).values()]
      .filter((p) => p.closedOn && p.closedOn <= dayOf(at) && !lost(p.id))
      .map((p) => ({ id: p.id, name: p.name, last: ms(people.get(p.id)?.lastTouchAt ?? p.lastTouchAt) }))
      .filter((p) => p.last == null || at - p.last >= PAST_CLIENT_GAP_DAYS * DAY)
      .sort(longestFirst)
    for (const p of rest) add(p.id, `Past client · ${touchText(p.last, at).toLowerCase()}`, p)
  }
  return list
}

// Areas take turns until the block is full, so each gets an even share and one
// that runs out leaves its space to the others. Shown together, in the order
// the areas were picked. One spot per person.
export function fillBlock(areas, src, { at, now = Date.now(), size }) {
  const lists = areas.map((a) => candidates(a, src, { at, now }))
  const took = areas.map(() => [])
  const used = new Set()
  let n = 0
  let moved = true
  while (n < size && moved) {
    moved = false
    for (let i = 0; i < lists.length && n < size; i++) {
      let c = lists[i].shift()
      while (c && used.has(c.contactId)) c = lists[i].shift()
      if (!c) continue
      used.add(c.contactId)
      took[i].push(c)
      n += 1
      moved = true
    }
  }
  return took.flat()
}

// "15 people · 6 pre-approved, 5 past clients, 4 added by you"
export function mixText(list) {
  const n = new Map()
  for (const i of list) n.set(areaLabel(i.area), (n.get(areaLabel(i.area)) || 0) + 1)
  const mix = [...n].map(([label, c]) => `${c} ${label.toLowerCase()}`).join(', ')
  return `${list.length} ${list.length === 1 ? 'person' : 'people'}${mix ? ` · ${mix}` : ''}`
}

// ---- A saved block: a call_blocks row with its items ------------------------

const TALKED = new Set(['talked', 'meeting_set'])
export const blockEnd = (b) => new Date(b.starts_at).getTime() + b.duration_min * MIN

export function blockCounts(b) {
  const items = (b.items || []).filter((i) => i.status !== 'removed')
  const of = (s) => items.filter((i) => i.status === s).length
  return { total: items.length, calls: of('done'), skipped: of('skipped'), left: of('queued'), talked: items.filter((i) => i.status === 'done' && TALKED.has(i.outcome)).length }
}

// 'planned' | 'running' | 'done': over once ended, out of time, or out of people.
export function blockState(b, now = Date.now()) {
  if (b.status === 'done' || now >= blockEnd(b)) return 'done'
  if (now < new Date(b.starts_at).getTime()) return 'planned'
  return blockCounts(b).left ? 'running' : 'done'
}
// The block to work now: the latest one started, if two overlap.
export const runningBlock = (blocks, now = Date.now()) => (blocks || []).filter((b) => blockState(b, now) === 'running').sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at))[0] || null

const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const blockTimes = (b) => `${clock(b.starts_at)} – ${clock(blockEnd(b))}`
export const blockTitle = (b) => ['Call block', ...(b.focus_areas || []).map(areaLabel)].join(' · ')

const calls = (n) => `${n} ${n === 1 ? 'call' : 'calls'}`
// Calendar: "12 / 15" ahead or under way; "Done · 12 calls · 4 talked".
export function blockProgress(b, now = Date.now()) {
  const c = blockCounts(b)
  if (blockState(b, now) !== 'done') return `${c.calls + c.skipped} / ${c.total}`
  return [`Done · ${calls(c.calls)}`, `${c.talked} talked`, c.left && `${c.left} not reached`].filter(Boolean).join(' · ')
}
// Today's done area.
export function endedLine(b) {
  const c = blockCounts(b)
  return `Call block ended: ${calls(c.calls)}, ${c.talked} talked${c.left ? `. ${c.left} not reached went back to your queue.` : '.'}`
}

// As the calendar views render events (contactEvents.toCalendarEvent's shape).
export function blockEvent(b, now = Date.now()) {
  return {
    id: `block:${b.id}`,
    source_account: `os-${b.business_id}`,
    title: blockTitle(b),
    starts_at: b.starts_at,
    ends_at: new Date(blockEnd(b)).toISOString(),
    is_all_day: false,
    location: blockProgress(b, now),
    status: blockState(b, now) === 'done' ? 'done' : 'scheduled',
    block: b,
  }
}

// A running block's waiting items as Today rows. Anyone snoozed or flagged
// since the block was filled is passed over. dial: what the Dialer needs, on
// the cadence when the person is, so an attempt still counts as one.
export function blockRows(b, { dialRows, skips, badNumbers } = {}, now = Date.now()) {
  const rowById = new Map((dialRows || []).map((r) => [r.id, r]))
  return (b?.items || [])
    .filter((i) => i.status === 'queued' && !skips?.has?.(i.contact_id) && !badNumbers?.has?.(i.contact_id))
    .sort((x, y) => x.position - y.position)
    .map((i) => {
      const row = rowById.get(i.contact_id) || { id: i.contact_id, name: i.contact?.name, phone: i.contact?.phone, stage: null }
      const dial = { ...(dialItem(row, now) || themeItem(row, now) || { id: row.id, book: 'bay', row, calls: 0, kind: 'block', textKey: null }), label: areaLabel(i.focus_area), hint: i.reason }
      return { key: `contact:${i.contact_id}`, itemId: i.id, kind: 'call', list: 'calls', group: 'today', book: 'bay', contactId: i.contact_id, name: row.name || '(no name)', why: i.reason || areaLabel(i.focus_area), at: null, dueAt: null, phone: row.phone || null, stage: row.stage ?? null, dial, src: dial }
    })
}
