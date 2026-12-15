// FollowUpBoss activity fetchers + field mapping for the scheduled activity
// sync. Pulls the five human-touch activity types and normalizes each into an
// `activities` row (business_id 'bay', source_crm 'fub').
//
// VERIFY BEFORE FIRST REAL RUN (same convention as fub.ts): the list-endpoint
// paths, their response list keys, and the per-type date/body field names below
// are written from FollowUpBoss's documented API shape and should be checked
// against a live response and adjusted here. The sync function logs raw payload
// shape to sync_log.message on error to make that first-pass adjustment fast.

import { fubGet } from './fub.ts'
import { isBotNoteBody } from './bot-draft.ts'

// Paginate a FUB activity list endpoint. `listKeys` are candidate top-level
// array keys (FUB casing varies by resource); the first present wins.
async function fubListActivity(path, listKeys, sinceIso, extraParams = {}) {
  const limit = 100
  let offset = 0
  const items = []
  const pick = (json) => {
    for (const k of listKeys) {
      if (Array.isArray(json[k])) return json[k]
      if (Array.isArray(json._embedded?.[k])) return json._embedded[k]
    }
    return []
  }
  while (true) {
    const params = { limit, offset, sort: 'updated', ...extraParams }
    if (sinceIso) params.updatedAfter = sinceIso
    const json = await fubGet(path, params)
    const page = pick(json)
    if (page.length === 0) break
    items.push(...page)
    if (page.length < limit) break
    offset += limit
  }
  return items
}

export const fetchCalls = (since) => fubListActivity('/calls', ['calls'], since)
export const fetchNotes = (since) => fubListActivity('/notes', ['notes'], since)
export const fetchAppointments = (since) => fubListActivity('/appointments', ['appointments'], since)

export const fetchEmails = (since) => fubListActivity('/emails', ['emails', 'emailEvents'], since)

// Emails don't list account-wide (FUB 400s without a person filter), so they
// are fetched per contact by personId. VERIFY on first run: confirm the list
// key ('emails') and that `personId` is the accepted filter param for /emails.
// See docs/phase-priority-leads-setup.md.
export const fetchEmailsForContact = (personId, since) =>
  fubListActivity('/emails', ['emails', 'emailEvents'], since, { personId })

// Texts don't list account-wide either: FUB 400s "personId, threadId, phone,
// toNumber, fromNumber, ..." without one of those filters. So texts ride along
// with the per-contact email pass, by personId.
export const fetchTextsForContact = (personId, since) =>
  fubListActivity('/textMessages', ['textMessages', 'textmessages'], since, { personId })

// --- Pure mapping helpers (unit-tested) ------------------------------------

const OCCURRED_FIELDS = {
  call: ['created'],
  text: ['created', 'sent'],
  email: ['created', 'sent'],
  note: ['created'],
  appointment: ['date', 'start', 'created'],
}

export function occurredAt(rec, type) {
  const order = OCCURRED_FIELDS[type] || ['created']
  for (const k of order) {
    if (rec[k]) return rec[k]
  }
  return null
}

export function snippet(rec, type) {
  switch (type) {
    case 'call':
      return rec.note || rec.outcome || (rec.duration ? `Call · ${rec.duration}s` : 'Call')
    case 'text':
      return rec.message || rec.body || 'Text'
    case 'email':
      return rec.subject || rec.body || 'Email'
    case 'note':
      return rec.body || rec.subject || 'Note'
    case 'appointment':
      return rec.title || rec.description || 'Appointment'
    default:
      return null
  }
}

// Direction of a FUB call. FUB call records carry `isIncoming` (boolean).
// VERIFY on first live payload that this field is present and named this way;
// if it differs, adjust here — an unrecognized shape returns null (the call is
// then excluded from the outbound count, failing safe rather than mis-counting).
export function callDirection(rec) {
  if (rec.isIncoming === false) return 'outbound'
  if (rec.isIncoming === true) return 'inbound'
  return null
}

// Chandler's own addresses (FUB_MY_EMAILS, comma-separated): mail from one of
// them is outbound. Spec 2026-12-10 Replies.
export const myEmailsFrom = (get) =>
  String(get('FUB_MY_EMAILS') || 'chandler@baywayhtx.com')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

const address = (v) => {
  if (!v) return ''
  if (typeof v === 'object') return String(v.email || v.address || '').trim().toLowerCase()
  const m = String(v).match(/<([^>]+)>/)
  return (m ? m[1] : String(v)).trim().toLowerCase()
}
export const emailFrom = (rec) => address(rec.from ?? rec.fromEmail ?? rec.sender ?? rec.fromAddress ?? rec.addresses?.from?.[0])

// Direction of a FUB email. FUB's email record carries `status`: 'Received'
// is inbound, 'Sent' outbound, 'Failed' was never sent (null, not a touch).
// FUB sends no sender (addresses.from is always empty), so status is the
// source of truth; the flags and the sender comparison are fallbacks for
// payloads without a status. Unknown shape -> null (the reply rule then
// ignores the row, failing safe). With no list of his
// addresses there is nothing to compare against, so that is null too: his own
// mail must never be labelled inbound for lack of a list.
export function emailDirection(rec, myEmails = []) {
  const status = String(rec.status || '').toLowerCase()
  if (status === 'received') return 'inbound'
  if (status === 'sent') return 'outbound'
  if (status === 'failed') return null
  if (rec.isIncoming === true || rec.incoming === true || rec.direction === 'inbound') return 'inbound'
  if (rec.isIncoming === false || rec.incoming === false || rec.direction === 'outbound') return 'outbound'
  const mine = (myEmails || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean)
  if (mine.length === 0) return null
  const from = emailFrom(rec)
  if (!from) return null
  return mine.includes(from) ? 'outbound' : 'inbound'
}

// contactIdByExternal: Map<fub person id (string), our contacts.id (uuid)>
// myEmails: Chandler's own addresses (see myEmailsFrom); decides email direction
// when the payload carries no flag. Optional, so existing callers keep working.
export function mapActivity(rec, type, contactIdByExternal, { myEmails = [] } = {}) {
  const personId = rec.personId ?? rec.person?.id ?? null
  return {
    business_id: 'bay',
    source_crm: 'fub',
    // Namespaced so numeric ids reused across endpoints don't collide under
    // the unique(source_crm, external_id) constraint on `activities`.
    external_id: `${type}-${rec.id}`,
    // A Duet note ([CA bot draft] or [CA enrich]) is not a human touch (spec
    // 2026-12-10 Duet): same note-<id> key on every path, type bot_note.
    type: type === 'note' && isBotNoteBody(rec.body) ? 'bot_note' : type,
    direction:
      // Texts use the payload flag only: a phone number is never in his
      // email list, so the sender comparison would mislabel them.
      type === 'call' || type === 'text'
        ? callDirection(rec)
        : type === 'email'
          ? emailDirection(rec, myEmails)
          : null,
    contact_id: (personId != null && contactIdByExternal.get(String(personId))) || null,
    occurred_at: occurredAt(rec, type),
    notes: snippet(rec, type),
    raw: rec,
  }
}

// One row per external_id. Postgres refuses an upsert batch that hits the same
// conflict key twice ("ON CONFLICT DO UPDATE command cannot affect row a second
// time") and the whole run fails. The per-contact email pass produces exactly
// that when one email involves two Bayway contacts, and offset paging over a
// list sorted by `updated` can repeat a record that changes mid-run. Keep the
// first row: an email row carries the contact it was fetched for.
export function dedupeByExternalId(rows) {
  const seen = new Set()
  return rows.filter((r) => {
    if (seen.has(r.external_id)) return false
    seen.add(r.external_id)
    return true
  })
}

// The per-contact /emails pass (spec 2026-12-10 Replies). Every run: contacts
// touched since the last run. Every 15 minutes (a "wide" round): also every
// board contact, every contact with an open task, and everyone he emailed in
// 30 days, each fetched from the last wide round so nothing between rounds is
// missed. FUB can't list emails account-wide, so this is the whole mechanism
// unless the account owner registers the emailsCreated webhook.
//
// A wide round can be bigger than one run's time budget (one FUB call per
// contact). settings.fub_email_pass holds the round's progress:
//   wide_at  - when the last complete, clean round began (its fetch window)
//   cursor   - last contact id fetched in the round in progress (id order)
//   round_at - when the round in progress began
//   failed   - a contact fetch failed somewhere in the round in progress
// A run out of time saves the cursor; the next run resumes after it with the
// same wide_at, so every contact is reached even if no single run fits them
// all. wide_at moves (to round_at) only when a round finishes with no failure.
export const WIDE_EVERY_MS = 15 * 60_000
// Stop starting new wide fetches this long after the pass began, well inside
// the edge function's wall-clock limit.
export const EMAIL_PASS_BUDGET_MS = 60_000
const DAY_MS = 86_400_000

// Stop starting wide fetches once the budget is spent, but only after at least
// one this run: the un-budgeted recent contacts can use the whole budget, and
// a run that fetched no wide contact would leave the round stuck.
export const wideBudgetSpent = (done, elapsedMs) => done > 0 && elapsedMs >= EMAIL_PASS_BUDGET_MS

export const isWidePass = (pass, now = Date.now()) =>
  !!pass?.round_at || !pass?.wide_at || now - new Date(pass.wide_at).getTime() >= WIDE_EVERY_MS

// recent: always fetched, first (their window since the last run is lost if
// skipped); on a wide run they reach back to wide_at too. wideQueue: the rest
// of the wide set in id order after the cursor, fetched while the budget lasts.
export function emailPassPlan({ recent = [], active = [], withTasks = [], emailed = [], since, pass = null, now = Date.now() }) {
  const wide = isWidePass(pass, now)
  const wideSince = pass?.wide_at || new Date(now - 30 * DAY_MS).toISOString()
  const hasId = (c) => c.external_id
  const recentOut = new Map()
  for (const c of recent.filter(hasId)) recentOut.set(c.id, { ...c, since: wide ? wideSince : since })
  if (!wide) return { wide, recent: [...recentOut.values()], wideQueue: [] }
  const cursor = pass?.cursor != null ? String(pass.cursor) : null
  const queue = new Map()
  for (const c of [...active, ...withTasks, ...emailed].filter(hasId)) {
    if (recentOut.has(c.id) || queue.has(c.id)) continue
    if (cursor != null && String(c.id) <= cursor) continue
    queue.set(c.id, { ...c, since: wideSince })
  }
  const wideQueue = [...queue.values()].sort((a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0))
  return { wide, recent: [...recentOut.values()], wideQueue }
}

// The settings.fub_email_pass value to store after a run, or null for no
// change. finished: the wide queue was fully worked this run. lastId: last
// wide contact fetched this run. failed: a contact fetch failed this run.
export function nextEmailPassState({ prev = null, wide, now = Date.now(), finished = false, lastId = null, failed = false }) {
  if (!wide) return null
  const wideAt = prev?.wide_at || null
  const roundAt = prev?.round_at || new Date(now).toISOString()
  const roundFailed = !!prev?.failed || !!failed
  if (finished) return { wide_at: roundFailed ? wideAt : roundAt }
  const next = { wide_at: wideAt, cursor: lastId ?? prev?.cursor ?? null, round_at: roundAt }
  if (roundFailed) next.failed = true
  return next
}

// A fubGet error for a record FUB no longer has (fubGet throws
// "FUB GET <path> -> 404: ..."). A person deleted in FUB has no emails to
// fetch; counting it as a failure would hold every wide round forever.
export const isNotFoundError = (e) => / -> 404\b/.test(String(e?.message || ''))

// One skipped-line entry for every contact fetch that failed in a pass.
export function failureSummary(errors, kind = 'email') {
  if (!errors.length) return null
  const first = String(errors[0]?.message || errors[0]).slice(0, 100)
  return `${kind}: ${errors.length} contact${errors.length === 1 ? '' : 's'} failed (${first})`
}

export const isEmailEvent = (event) => /^emails(Created|Updated)$/i.test(String(event || ''))

// One email by id (webhook path).
export const fetchEmailById = (id) => fubGet(`/emails/${id}`, {})
