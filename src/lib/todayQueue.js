// Today's queue (spec 2026-12-10 Today, sections 2 and 7). Pure: the same
// lists Workbench builds (workLists.js), plus waiting bot drafts, replies,
// today's past-client picks and quiet deals, as one list of rows in fixed
// groups: Handed to you, Replied to you, Overdue, Due today.
// Item: { key, kind: 'call'|'file'|'reply'|'handoff'|'text', list, group, book,
//         contactId, name, why, at, dueAt, phone, email, urgent, theme,
//         cadence, attempt, stage, dial, src, onlyIn }
// stage: the contact's pipeline stage (null for picks). dial: the dial /
// theme item behind a call (for power dialing); a promoted Up Next row
// carries the matching one.
// Keys for calls and files are Workbench's itemKey() (contact:<id>, or the
// file's own key), so dial_skips, work_items and day order line up.
import { reasonText } from './priorityQueue'
import { botLabel, TYPE_LABEL } from './drafts'
import { BOT as STATUS_BOT, whoLine } from './statusUpdates'
import { isSnoozed } from './snooze'
import { itemKey } from './workNext'
import { ATTEMPTS } from './dialList'

const PARTNER_BOT = 'weekly_partner'

export const GROUPS = [
  { key: 'handed', label: 'Handed to you' },
  { key: 'replied', label: 'Replied to you' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Due today' },
]
const RANK = { handed: 0, replied: 1, overdue: 2, today: 3 }
export const GROUP_RANK = RANK
export const groupOf = (key) => GROUPS.find((g) => g.key === key)

export const SAVED_LISTS = [
  { key: 'calls', label: 'Calls' },
  { key: 'files', label: 'Files' },
  { key: 'partners', label: 'Partners' },
  { key: 'theme', label: "Today's theme" },
  { key: 'quiet', label: 'Going quiet' },
  { key: 'past_clients', label: 'Past clients' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'credit_repair', label: 'Credit repair' },
  { key: 'waiting', label: 'Waiting' },
]

// On the call cadence, and which try: an attempt is its step; "move to
// Nurture" is the last try (any outcome but Talked parks the lead).
export function cadenceOf(dial) {
  if (dial?.kind === 'attempt') return { cadence: true, attempt: dial.step ?? null }
  if (dial?.kind === 'move_nurture') return { cadence: true, attempt: ATTEMPTS }
  return { cadence: false, attempt: null }
}

// What a done mark records. A call is done for its current try only (a
// cadence lead logged at attempt 1 is back as attempt 2 later the same day),
// so its mark carries the attempt and due time; everything else is its key.
export const doneKey = (item) => (item?.kind === 'call' ? `${item.key}@${item.attempt ?? ''}:${item.dueAt ?? ''}` : item?.key)
// A done mark for a file (workbench.js file keys), for the wrap's count.
const FILE_KEY = /^(estimate|application|disclosed|mpg_task|custom):[^@]*$/
export const isFileDoneKey = (k) => FILE_KEY.test(String(k || ''))

// A time in ms, or null when missing or unreadable. A date-only value
// (YYYY-MM-DD) reads as noon that day.
const ms = (v) => {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v)
  const t = new Date(s.length === 10 ? `${s}T12:00:00` : s).getTime()
  return Number.isFinite(t) ? t : null
}
const startOfDay = (now) => {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// c: an Up Next row (has bucket) or a dial / theme item (has row).
function callItem(c, list, today0, now) {
  const row = c.row || c
  if (c.bucket) {
    const reached = c.bucket === 'reached_out'
    const due = ms(row.oldest_open_due_at)
    return {
      key: itemKey(c),
      kind: 'call',
      list,
      group: reached ? 'replied' : 'overdue',
      book: row.business_id,
      contactId: c.id,
      name: row.name || '(no name)',
      why: reasonText(c, now),
      at: ms(row.last_inbound_at) ?? due,
      dueAt: due,
      phone: row.phone || null,
      urgent: reached,
      stage: row.stage ?? null,
      src: c,
    }
  }
  const dueAt = ms(c.dueAt)
  return {
    key: itemKey(c),
    kind: 'call',
    list,
    group: dueAt != null && dueAt < today0 ? 'overdue' : 'today',
    theme: !!c.theme,
    book: c.book,
    contactId: c.id,
    name: row.name || '(no name)',
    why: [c.label, c.hint].filter(Boolean).join(' · '),
    at: ms(row.crm_created_at),
    dueAt,
    phone: row.phone || null,
    ...cadenceOf(c),
    stage: row.stage ?? c.stage ?? null,
    dial: c,
    src: c,
  }
}

// A promoted Up Next row keeps its group, why and time, and takes the call
// fields of the same contact's dial / theme item, if any.
function withDial(item, d) {
  if (!d) return item
  const { item: dial, list } = d
  return {
    ...item,
    list,
    theme: !!dial.theme,
    ...cadenceOf(dial),
    dial,
  }
}

function fileItem(f) {
  return {
    key: itemKey(f),
    kind: 'file',
    list: 'files',
    group: f.late ? 'overdue' : 'today',
    book: f.book,
    contactId: f.contactId || null,
    name: f.name || f.title,
    why: [f.title, f.why].filter(Boolean).join(' · '),
    at: ms(f.since),
    dueAt: ms(f.dueOn),
    src: f,
  }
}

const PROMOTED = new Set(['reached_out', 'overdue'])

// lists: workLists(); queue: the Up Next rows passed to workLists() (its
// reached-out and overdue rows are pushed ahead of the lists, so a contact who
// replied or has an overdue task shows there, not as today's cadence step;
// workLists() itself drops those rows when the contact is on the dial list);
// drafts: waiting bot_drafts; replies: the Replies plan's rows ({ id,
// contact_id, business_id, name, email, at, why }); picks: today's pending
// opportunity_picks; quiet: quietDeals() rows with name and phone merged in;
// parked: leadDetails.parkedItems() rows (credit repair check-ons and
// Waiting), pushed last; a due check-on for someone already on the queue as a
// call is left out there (one row per person). texts: waiting text_outbox rows.
// badNumbers: contact ids whose number is flagged bad. Their calls are left
// out, except a row for someone who just called in (their line works).
// One row per key: the first pushed (highest group) wins. Inputs are not
// changed. Any input may be null.
export function queueItems({ lists, queue, drafts, replies, picks, quiet, parked, texts, badNumbers, now = Date.now() } = {}) {
  const today0 = startOfDay(now)
  const bad = badNumbers || new Set()
  // Waiting (Release 1 #10): no calls to them until their date, unless they
  // replied.
  const waiting = new Set((parked || []).filter((p) => p.list === 'waiting').map((p) => p.contactId))
  const out = []
  const seen = new Set()
  const push = (it) => {
    if (!it || seen.has(it.key)) return
    if (it.kind === 'call' && it.group !== 'replied' && it.contactId && bad.has(it.contactId)) return
    if (it.kind === 'call' && it.group !== 'replied' && it.list !== 'waiting' && waiting.has(it.contactId)) return
    seen.add(it.key)
    out.push(it)
  }
  const list = (key) => (lists || []).find((l) => l?.key === key)?.items || []

  // Status updates: one row per loan and milestone, however many people
  // it goes to ("Status update ready: Clear to close · borrower, 2 agents").
  const updates = new Map()
  for (const d of drafts || []) {
    if (d.bot !== STATUS_BOT || !d.meta?.loan_id) continue
    const k = `${d.meta.loan_id}|${d.meta.milestone}`
    updates.set(k, [...(updates.get(k) || []), d])
  }
  for (const [k, ds] of updates) {
    const first = ds[0]
    push({
      key: `status:${k}`,
      kind: 'handoff',
      list: 'drafts',
      group: 'handed',
      book: first.business_id,
      contactId: first.contact_id || null,
      name: first.meta.borrower || first.to_name || '(no name)',
      why: `Status update ready: ${first.meta.label || 'new milestone'} · ${whoLine(ds.map((d) => d.meta.role))}`,
      at: Math.min(...ds.map((d) => ms(d.created_at))),
      dueAt: null,
      urgent: true,
      src: first,
    })
  }
  // Weekly partner updates: one row for the week's batch
  // ("Weekly partner updates: 6 ready"), reviewed together in Drafts.
  const partnerDrafts = (drafts || []).filter((d) => d.bot === PARTNER_BOT)
  if (partnerDrafts.length) {
    const first = partnerDrafts[0]
    const n = partnerDrafts.length
    push({
      key: `partners:${first.meta?.week || 'week'}`,
      kind: 'handoff',
      list: 'drafts',
      group: 'handed',
      book: first.business_id,
      contactId: null,
      name: 'Referral partners',
      why: `Weekly partner updates: ${n} ready`,
      at: Math.min(...partnerDrafts.map((d) => ms(d.created_at))),
      dueAt: null,
      urgent: true,
      src: first,
    })
  }
  for (const d of drafts || []) {
    if (d.bot === STATUS_BOT && d.meta?.loan_id) continue
    if (d.bot === PARTNER_BOT) continue
    const type = (TYPE_LABEL[d.draft_type] || 'a draft').toLowerCase()
    push({
      key: `draft:${d.id}`,
      kind: 'handoff',
      list: 'drafts',
      group: 'handed',
      book: d.business_id,
      contactId: d.contact_id || null,
      name: d.to_name || '(no name)',
      why: `${botLabel(d.bot)} drafted ${type}`,
      at: ms(d.created_at),
      dueAt: null,
      urgent: true,
      src: d,
    })
  }
  for (const t of texts || []) {
    push({
      key: `text:${t.id}`,
      kind: 'text',
      list: 'drafts',
      group: 'handed',
      book: t.business_id,
      contactId: t.contact_id,
      name: t.contacts?.name || '(no name)',
      why: `${t.opened_at ? 'Text opened, did it send?' : 'Text ready'}${t.label ? ` · ${t.label}` : ''}`,
      at: ms(t.created_at),
      dueAt: null,
      urgent: true,
      src: t,
    })
  }
  for (const r of replies || []) {
    push({
      key: `reply:${r.id}`,
      kind: 'reply',
      list: 'calls',
      group: 'replied',
      book: r.business_id,
      contactId: r.contact_id,
      name: r.name || '(no name)',
      why: r.why || 'Replied by email',
      at: ms(r.at),
      dueAt: null,
      email: r.email || null,
      subject: r.subject || '',
      sub: r.sub || null,
      urgent: true,
      src: r,
    })
  }
  const dialById = new Map()
  for (const key of ['calls', 'partners']) {
    for (const c of list(key)) if (!c.bucket && !dialById.has(c.id)) dialById.set(c.id, { item: c, list: key })
  }
  const promote = (r) => withDial(callItem(r, 'calls', today0, now), dialById.get(r.id))
  const promoted = (queue || []).filter((r) => PROMOTED.has(r?.bucket))
  for (const r of promoted.filter((r) => r.bucket === 'reached_out')) push(promote(r))
  for (const r of promoted.filter((r) => r.bucket === 'overdue')) push(promote(r))
  for (const c of list('calls')) push(callItem(c, 'calls', today0, now))
  for (const p of list('partners')) push(callItem(p, 'partners', today0, now))
  for (const f of list('files')) push(fileItem(f))
  // One row per person: a past client already on the queue as a call keeps
  // that row (it is due today anyway).
  const called = new Set(out.filter((i) => i.kind === 'call' && i.key.startsWith('contact:')).map((i) => i.contactId))
  for (const p of picks || []) {
    if (called.has(p.contact_id)) continue
    push({
      key: `pick:${p.id}`,
      kind: 'call',
      list: 'past_clients',
      group: 'today',
      book: 'bay',
      contactId: p.contact_id,
      name: p.contacts?.name || '(no name)',
      why: p.ai_note?.headline || 'Past client check-in',
      at: ms(p.created_at),
      dueAt: null,
      phone: p.contacts?.phone || null,
      stage: null,
      src: p,
    })
  }
  for (const q of quiet || []) {
    push({
      key: `quiet:${q.contactId}`,
      kind: 'call',
      list: 'quiet',
      group: 'overdue',
      book: q.biz,
      contactId: q.contactId,
      name: q.name || '(no name)',
      why: `${q.stage} · quiet ${q.daysSinceTouch} days / limit ${q.limit}`,
      at: null,
      dueAt: null,
      phone: q.phone || null,
      stage: q.stage ?? null,
      onlyIn: 'quiet',
      over: q.over,
      src: q,
    })
  }
  for (const p of parked || []) {
    if (!p.onlyIn && called.has(p.contactId)) push({ ...p, onlyIn: p.list })
    else push(p)
  }
  return out
}

const nullsLast = (a, b) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : a - b)

// A strict order: group; in Overdue, quiet deals after the rest (most days
// over first), the rest most overdue first; in Due today, the theme first,
// then earliest due; then oldest. Missing times go last.
function compare(a, b) {
  const g = RANK[a.group] - RANK[b.group]
  if (g) return g
  if (a.group === 'overdue') {
    const qa = a.onlyIn === 'quiet' ? 1 : 0
    const qb = b.onlyIn === 'quiet' ? 1 : 0
    if (qa !== qb) return qa - qb
    if (qa) return (b.over || 0) - (a.over || 0)
    return nullsLast(a.dueAt, b.dueAt) || nullsLast(a.at, b.at)
  }
  if (a.group === 'today') return (b.theme ? 1 : 0) - (a.theme ? 1 : 0) || nullsLast(a.dueAt, b.dueAt) || nullsLast(a.at, b.at)
  return nullsLast(a.at, b.at)
}

export function inList(item, list) {
  if (!list) return !item.onlyIn
  if (list === 'quiet') return item.onlyIn === 'quiet'
  if (list === 'credit_repair' || list === 'waiting') return item.list === list
  if (item.onlyIn) return false
  if (list === 'calls') return (item.kind === 'call' || item.kind === 'reply') && item.list === 'calls'
  if (list === 'files') return item.kind === 'file'
  if (list === 'partners') return item.list === 'partners'
  if (list === 'theme') return !!item.theme
  if (list === 'past_clients') return item.list === 'past_clients'
  if (list === 'drafts') return item.kind === 'handoff' || item.kind === 'text'
  return true
}

// The rows to show: in the saved list (or the main queue), not done (done:
// doneKey() marks), not
// snoozed, in group order. snoozeCount: times snoozed (for "snoozed 3x").
export function visibleQueue(items, { list = null, snoozes, done, now = Date.now() } = {}) {
  const sn = new Map((snoozes || []).map((s) => [s.item_key, s]))
  const finished = done || new Set()
  return (items || [])
    .filter((i) => inList(i, list) && !finished.has(doneKey(i)) && !isSnoozed(sn.get(i.key), now))
    .sort(compare)
    .map((i) => ({ ...i, snoozeCount: sn.get(i.key)?.count || 0 }))
}
