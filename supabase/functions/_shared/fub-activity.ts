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
export const fetchTexts = (since) => fubListActivity('/textMessages', ['textMessages', 'textmessages'], since)
export const fetchNotes = (since) => fubListActivity('/notes', ['notes'], since)
export const fetchAppointments = (since) => fubListActivity('/appointments', ['appointments'], since)

export const fetchEmails = (since) => fubListActivity('/emails', ['emails', 'emailEvents'], since)

// Emails don't list account-wide (FUB 400s without a person filter), so they
// are fetched per contact by personId. VERIFY on first run: confirm the list
// key ('emails') and that `personId` is the accepted filter param for /emails.
// See docs/phase-priority-leads-setup.md.
export const fetchEmailsForContact = (personId, since) =>
  fubListActivity('/emails', ['emails', 'emailEvents'], since, { personId })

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
export const emailFrom = (rec) => address(rec.from ?? rec.fromEmail ?? rec.sender ?? rec.fromAddress)

// Direction of a FUB email or text. A payload flag wins; else the sender is
// compared with his addresses. VERIFY on the first live email payload which
// of these fields FUB sends, and trim this to it. Unknown shape -> null (the
// reply rule then ignores the row, failing safe). With no list of his
// addresses there is nothing to compare against, so that is null too: his own
// mail must never be labelled inbound for lack of a list.
export function emailDirection(rec, myEmails = []) {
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
    type,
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
// touched since the last run. Every 15 minutes (a "wide" pass): also every
// board contact, every contact with an open task, and everyone he emailed in
// 30 days, each fetched from the last wide pass so nothing between passes is
// missed. FUB can't list emails account-wide, so this is the whole mechanism
// unless the account owner registers the emailsCreated webhook.
export const WIDE_EVERY_MS = 15 * 60_000
const DAY_MS = 86_400_000

export const isWidePass = (lastWideAt, now = Date.now()) =>
  !lastWideAt || now - new Date(lastWideAt).getTime() >= WIDE_EVERY_MS

export function emailPassPlan({ recent = [], active = [], withTasks = [], emailed = [], since, lastWideAt = null, now = Date.now() }) {
  const wide = isWidePass(lastWideAt, now)
  const wideSince = lastWideAt || new Date(now - 30 * DAY_MS).toISOString()
  const out = new Map()
  for (const c of recent) out.set(c.id, { ...c, since })
  if (wide) for (const c of [...recent, ...active, ...withTasks, ...emailed]) out.set(c.id, { ...c, since: wideSince })
  return { wide, contacts: [...out.values()].filter((c) => c.external_id) }
}

export const isEmailEvent = (event) => /^emails(Created|Updated)$/i.test(String(event || ''))

// One email by id (webhook path).
export const fetchEmailById = (id) => fubGet(`/emails/${id}`, {})
