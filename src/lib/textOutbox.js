// Texts waiting for the LO to send from their own phone (Updog specs M6,
// 03-workflows.md section 12). The rules, pure: textOutboxData.js loads and
// writes. Nothing is sent from here: a text waits in Today, the LO opens it in
// Messages and marks it sent. Only loan status texts are lined up for now;
// marketing texts wait for compliance.
import { milestoneOf, newestByLoan } from './statusUpdates'
import { firstName } from './dialTexts'
import { phoneDigits } from './badNumbers'
import { zonesFor } from './dialerCompliance'

export const MAX_WAITING = 50
export const EXPIRE_DAYS = 3
const DAY = 86_400_000

// Texting hours can be narrowed in Settings, never widened past 8 AM-9 PM.
export const EARLIEST = 8
export const LATEST = 21
// Milestones that line up a text unless Settings says otherwise: the ones a
// borrower acts on or has been waiting for.
export const DEFAULT_MILESTONES = ['disclosed', 'approved_with_conditions', 'clear_to_close', 'funded']

// settings.texting -> { start, end, milestones }
export function resolveTexting(value) {
  const hour = (v, d) => (Number.isInteger(v) && v >= EARLIEST && v <= LATEST ? v : d)
  let start = hour(value?.start, EARLIEST)
  let end = hour(value?.end, LATEST)
  if (start >= end) [start, end] = [EARLIEST, LATEST]
  return { start, end, milestones: Array.isArray(value?.milestones) ? value.milestones.filter(milestoneOf) : DEFAULT_MILESTONES }
}

// The number to text, or null when it isn't a whole US number.
export function textPhone(raw) {
  const d = String(raw ?? '').replace(/\D/g, '')
  if (d.length === 10) return `+1${d}`
  return d.length === 11 && d.startsWith('1') ? `+${d}` : null
}

// rows: text_stops. -> (phone, contactId) => true when they asked not to be texted.
export function stopCheck(rows) {
  const phones = new Set((rows || []).map((r) => r.phone_digits))
  const ids = new Set((rows || []).map((r) => r.contact_id).filter(Boolean))
  return (phone, contactId = null) => phones.has(phoneDigits(phone)) || (!!contactId && ids.has(contactId))
}

const hourIn = (zone, now) => Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(now)) % 24
export const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`

// Whether it is texting hours where this number is (its area code; every zone
// it could be in has to be open). -> { ok, reason }
export function textingWindow(phone, { start, end }, now = Date.now()) {
  const open = zonesFor({ phone_e164: phone }).every((z) => {
    const h = hourIn(z, now)
    return h >= start && h < end
  })
  return open ? { ok: true, reason: null } : { ok: false, reason: `Texts go out ${hourLabel(start)} to ${hourLabel(end)}, their time.` }
}

// {me} is filled in when the text is opened (fillMe).
export const composeStatusText = (m, name) =>
  `Hi ${firstName(name)}, it's {me} with Bayway. Quick update on your loan: ${m.client}. Text me back with any questions.`
export const fillMe = (body, me) => String(body || '').replaceAll('{me}', String(me || '').trim() || 'your loan officer')

const refKey = (loanId, key) => `status_update:${loanId}:${key}`

// New milestones -> borrower texts to line up.
// milestones: loan_milestones rows; loans: { id, business_id, contact_id,
// borrower_first, borrower_name, scenario_auto, scenario_override }; contacts:
// { id, name, phone }; existing: this feature's text_outbox rows for these
// loans, any status ({ id, ref_key, source_ref, status }); waiting: how many
// texts wait now; stopped: stopCheck(); dnc: Set of E.164 numbers.
// -> { rows, replaced (ids of waiting texts a newer milestone outdates), skipped }
export function buildStatusTexts({ milestones, loans, contacts, existing, waiting = 0, stopped, dnc = new Set(), texting = resolveTexting(null) }) {
  const loanBy = new Map((loans || []).map((l) => [l.id, l]))
  const contactBy = new Map((contacts || []).map((c) => [c.id, c]))
  const known = new Set((existing || []).map((e) => e.ref_key))
  const rows = []
  const replaced = []
  const skipped = { off: 0, already: 0, no_phone: 0, stopped: 0, full: 0 }
  for (const [loanId, { m }] of newestByLoan(milestones)) {
    const l = loanBy.get(loanId)
    if (!l || (l.business_id && l.business_id !== 'bay') || (l.scenario_override ?? l.scenario_auto)) continue
    const key = refKey(loanId, m.key)
    for (const e of existing || []) {
      if (e.status !== 'waiting' || e.source_ref !== loanId || e.ref_key === key) continue
      const old = milestoneOf(String(e.ref_key).split(':')[2])
      if (!old || old.rank < m.rank) replaced.push(e.id)
    }
    if (!texting.milestones.includes(m.key)) { skipped.off++; continue }
    if (known.has(key)) { skipped.already++; continue }
    const c = contactBy.get(l.contact_id)
    const to = textPhone(c?.phone)
    if (!to) { skipped.no_phone++; continue }
    if (stopped(to, c.id) || dnc.has(to)) { skipped.stopped++; continue }
    if (waiting - replaced.length + rows.length >= MAX_WAITING) { skipped.full++; continue }
    rows.push({
      business_id: 'bay', contact_id: c.id, to_phone_e164: to,
      body: composeStatusText(m, l.borrower_first || c.name || l.borrower_name),
      source: 'status_update', source_ref: loanId, ref_key: key, label: m.label,
    })
  }
  return { rows, replaced, skipped }
}

export const recentSince = (now = Date.now()) => new Date(now - EXPIRE_DAYS * DAY).toISOString()
export const expiredLine = (n) => (n ? `${n} text${n === 1 ? '' : 's'} expired without being sent.` : null)
