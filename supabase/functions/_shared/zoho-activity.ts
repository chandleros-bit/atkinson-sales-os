// Zoho CRM (MPG) ACTIVITY fetchers + field mapping for the scheduled MPG
// activity sync. Pulls the three Zoho activity modules that map onto the feed's
// human-touch types — Calls, Events (meetings), Notes — and normalizes each
// into an `activities` row (business_id 'mpg', source_crm 'zoho'). Read-only:
// only GETs from Zoho. Mirrors the Bayway side (fub-activity.ts).
//
// Zoho has no first-class Text/Email list module the way FUB does, so MPG's
// feed carries call / appointment / note, plus emails read per lead from each
// record's Emails related list (see the Emails section below). The Activity screen already tolerates
// a partial type set (the type chips just show empty for missing kinds).
//
// VERIFY BEFORE FIRST REAL RUN (same convention as zoho.ts / zoho-tasks.ts):
// the module api names ('Calls', 'Events', 'Notes'), the datetime field names
// below, and that Who_Id (Calls/Events) and Parent_Id + $se_module (Notes)
// carry the ids used to resolve the contact. See docs/phase-activity-zoho-setup.md.

import { zohoGet, zohoList } from './zoho.ts'

export const fetchCalls = (apiHost, token, since) => zohoList(apiHost, token, 'Calls', since)
export const fetchEvents = (apiHost, token, since) => zohoList(apiHost, token, 'Events', since)
export const fetchNotes = (apiHost, token, since) => zohoList(apiHost, token, 'Notes', since)

// --- Pure mapping helpers (unit-tested) ------------------------------------

const OCCURRED_FIELDS = {
  call: ['Call_Start_Time', 'Created_Time'],
  appointment: ['Start_DateTime', 'Created_Time'],
  note: ['Created_Time', 'Modified_Time'],
}

export function occurredAt(rec, type) {
  const order = OCCURRED_FIELDS[type] || ['Created_Time']
  for (const k of order) {
    if (rec[k]) return rec[k]
  }
  return null
}

export function snippet(rec, type) {
  switch (type) {
    case 'call':
      return (
        rec.Description ||
        rec.Subject ||
        rec.Call_Purpose ||
        (rec.Call_Duration ? `Call · ${rec.Call_Duration}` : 'Call')
      )
    case 'appointment':
      return rec.Event_Title || rec.Subject || rec.Title || 'Meeting'
    case 'note':
      return rec.Note_Content || rec.Note_Title || 'Note'
    default:
      return null
  }
}

const PERSON_MODULES = new Set(['Contacts', 'Leads'])

// The Zoho record whose id should resolve to our contact, for a Call / Event.
// Zoho splits the association by module: a call on a Contact carries the person
// in Who_Id, but a call on a Lead carries it in What_Id with $se_module 'Leads'
// (Who_Id is null). MPG's book lives on Leads, so What_Id is the common case.
// What_Id is polymorphic (Deals/Accounts too), so trust it only for a person
// module. Who_Id wins when both are present.
function personExternalId(rec) {
  if (rec.Who_Id && rec.Who_Id.id) return String(rec.Who_Id.id)
  const se = rec['$se_module']
  if (PERSON_MODULES.has(se) && rec.What_Id && rec.What_Id.id) return String(rec.What_Id.id)
  return null
}

// The Zoho record whose id should resolve to our contact.
// Notes attach to a polymorphic parent — link only when that parent is a person
// module; a note on a Deal/Account has no contact to point at. Calls / Events
// use personExternalId (Who_Id, or a Lead in What_Id).
export function contactExternalId(rec, type) {
  if (type === 'note') {
    const pid = rec.Parent_Id && rec.Parent_Id.id ? String(rec.Parent_Id.id) : null
    if (!pid) return null
    const se = rec['$se_module']
    if (se && !PERSON_MODULES.has(se)) return null
    return pid
  }
  return personExternalId(rec)
}

// Direction of a Zoho call. Zoho Calls carry `Call_Type`, whose value may be
// 'Outbound'/'Inbound' or 'Outbound Call'/'Inbound Call' depending on layout,
// so match on a case-insensitive prefix. VERIFY the field name and value casing
// against a live Calls record; an unrecognized value returns null (excluded
// from the outbound count, failing safe).
export function callDirection(rec) {
  const t = String(rec.Call_Type || '').toLowerCase()
  if (t.startsWith('outbound')) return 'outbound'
  if (t.startsWith('inbound')) return 'inbound'
  return null
}

// contactIdByExternal: Map<zoho record id (string), our contacts.id (uuid)>
export function mapActivity(rec, type, contactIdByExternal) {
  const ext = contactExternalId(rec, type)
  return {
    business_id: 'mpg',
    source_crm: 'zoho',
    // Namespaced so ids reused across modules can't collide under the unique
    // (source_crm, external_id) constraint on `activities` (same as fub side).
    external_id: `${type}-${rec.id}`,
    type,
    direction: type === 'call' ? callDirection(rec) : null,
    contact_id: (ext && contactIdByExternal.get(ext)) || null,
    occurred_at: occurredAt(rec, type),
    notes: snippet(rec, type),
    raw: rec,
  }
}

// --- Emails (spec 2026-12-10 Replies) ---------------------------------------
// Zoho keeps email on each record's Emails related list, filled once
// Chandler turns on Zoho CRM's email sync for his MPG inbox. VERIFY on the
// first run with sync on: the list key ('email_related_list' in v2.1+), and
// the field names used here (message_id, sent, from.email, time, subject).

// Chandler's own addresses (ZOHO_MY_EMAILS, comma-separated): mail from one of
// them is outbound.
export const myZohoEmailsFrom = (get) =>
  String(get('ZOHO_MY_EMAILS') || 'chandler@mediapaymentsgroup.com')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

export async function fetchLeadEmails(apiHost, token, leadId) {
  const json = await zohoGet(apiHost, token, `Leads/${leadId}/Emails`)
  return json?.email_related_list || json?.Emails || json?.data || []
}

const fromAddress = (v) => {
  const s = String((v && typeof v === 'object' ? v.email : v) || '')
  const m = s.match(/<([^>]+)>/)
  return (m ? m[1] : s).trim().toLowerCase()
}

// Direction: Zoho's `sent` flag wins; else the sender is compared with his
// addresses. With no flag and no list of his addresses there is nothing to
// compare against, so null (the reply rule ignores it, failing safe) — his
// own mail must never be labelled inbound for lack of a list.
function zohoEmailDirection(rec, myEmails) {
  if (rec.sent === true) return 'outbound'
  if (rec.sent === false) return 'inbound'
  const mine = (myEmails || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean)
  if (mine.length === 0) return null
  const from = fromAddress(rec.from)
  if (!from) return null
  return mine.includes(from) ? 'outbound' : 'inbound'
}

export function mapZohoEmail(rec, contactId, myEmails = []) {
  const id = rec?.message_id || rec?.id
  if (!id) return null
  return {
    business_id: 'mpg',
    source_crm: 'zoho',
    external_id: `email-${id}`,
    type: 'email',
    direction: zohoEmailDirection(rec, myEmails),
    contact_id: contactId,
    occurred_at: rec.time || rec.sent_time || rec.Created_Time || null,
    notes: rec.subject || 'Email',
    raw: rec,
  }
}

const ALWAYS = new Set(['Open', 'Submitted'])
const IF_RECENT = new Set(['Not Contacted', 'Initial Lead Follow Up'])
const RECENT_MS = 30 * 86_400_000

// Which MPG leads to check this run: Open and Submitted always, the early
// stages only when touched in 30 days; most recently touched first; capped.
export function emailCheckList(rows, now = Date.now(), cap = 150) {
  const t = (r) => (r.last_touch_at ? new Date(r.last_touch_at).getTime() : 0)
  return rows
    .filter((r) => r.external_id && (ALWAYS.has(r.person_stage) || (IF_RECENT.has(r.person_stage) && now - t(r) <= RECENT_MS)))
    .sort((a, b) => (ALWAYS.has(b.person_stage) ? 1 : 0) - (ALWAYS.has(a.person_stage) ? 1 : 0) || t(b) - t(a))
    .slice(0, cap)
}

export const EMAIL_OFF_MESSAGE = 'Zoho email sync appears off'
const centralDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(d))

// The "appears off" line goes to sync_log at most once a Central day.
export const emailOffDue = (lastLoggedAt, now = new Date()) => !lastLoggedAt || centralDay(lastLoggedAt) !== centralDay(now)

// Guard: while Zoho's email sync is off, every per-lead pass spends up to 150
// API calls fetching empty lists. Once today's (Central) probe logged "appears
// off", skip the pass for the rest of that day; the first run of each new
// Central day probes again. lastLog: latest sync_log row for 'zoho-email'.
export const emailPassSkipped = (lastLog, now = new Date()) =>
  !!lastLog?.ran_at && lastLog.message === EMAIL_OFF_MESSAGE && centralDay(lastLog.ran_at) === centralDay(now)

// How the per-lead pass treats one lead's fetch error (zohoGet throws
// "Zoho GET <path> -> <status>: <body>"):
//   'gone' - 404, or Zoho's "invalid id" (a converted or deleted lead): no emails
//   'stop' - 401 / 429: every later call would fail too, so end the pass
//   'fail' - anything else: count it and go on to the next lead
export function leadEmailError(e) {
  const m = String(e?.message || e || '')
  if (/ -> (401|429)\b/.test(m)) return 'stop'
  if (/ -> 404\b/.test(m) || /id given seems to be invalid|invalid[ _]id/i.test(m)) return 'gone'
  return 'fail'
}

// One skipped-line entry for every lead whose email fetch failed.
export function leadFailureSummary(errors) {
  if (!errors.length) return null
  const first = String(errors[0]?.message || errors[0]).slice(0, 100)
  return `email (${errors.length} lead${errors.length === 1 ? '' : 's'} failed: ${first})`
}

// The 'zoho-email' sync_log line for this pass, as [count, message], or null.
// "Appears off" needs at least one lead read successfully with no email on any
// (if every lead errored, that's a failure, not sync off), once a Central day.
// A pass that stopped (401/429) or had any lead fail never says "off": it
// didn't read every lead, and "off" skips the pass for the rest of the day.
export function emailLogLine({ succeeded, emailCount, lastLoggedAt, now = new Date(), stopped = false, failed = 0 }) {
  if (emailCount > 0) return [emailCount, `email:${emailCount}`]
  if (stopped || failed > 0) return null
  if (succeeded > 0 && emailOffDue(lastLoggedAt, now)) return [0, EMAIL_OFF_MESSAGE]
  return null
}

// The run's status comes from the core fetchers (Calls) only: `since` is the
// last ok run, so an ok logged over a failed Calls fetch would lose that
// window's calls for good. The email pass failing is a skipped note.
export const activityRunFailed = ({ coreOk }) => coreOk === 0
