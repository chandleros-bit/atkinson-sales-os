// Credit repair check-on dates and the Waiting list (Updog specs Release 1
// #10, 03-workflows.md §16, 04-screens/04-leads.md). Bayway only.
// - lead_details.credit_repair_check_on (migration 0099): set when a lead is
//   moved to Credit Repair. On that date the lead shows in Today's Due today
//   ("Credit repair check-in (set 60 days ago)") until a call or note after
//   the date. Every dated lead shows in the Credit repair list.
// - Waiting: lead_snoozes (until_date, reason), the existing Up Next snooze.
//   Every active one shows in the Waiting list ("Back Feb 2 · reason").
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'
import { isMissingTable } from './loansData'
import { localDateKey } from './crmActions'

export const CHECK_ON_DAYS = 60
export const CHECK_ON_PRESETS = [30, 60, 90]

const addDays = (now, n) => {
  const d = new Date(now)
  d.setDate(d.getDate() + n)
  return localDateKey(d)
}
export const checkOnIn = (days, now = new Date()) => addDays(now, days)

// "Jan 15"; with the year ("Jan 15, 2028") only when it is 11+ months away,
// where the month alone could read as the past.
export function shortDate(key, now = new Date()) {
  const [y, m, d] = String(key).split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const far = Math.abs(date - new Date(now)) > 330 * 86_400_000
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(far ? { year: 'numeric' } : {}) })
}
const daysBetween = (fromIso, now) => Math.max(0, Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(fromIso).setHours(0, 0, 0, 0)) / 86_400_000))

// form { date: 'YYYY-MM-DD', note } -> the lead_details upsert row. Throws in plain words.
export function buildCheckOn(contactId, form, now = new Date()) {
  if (!contactId) throw new Error('Missing contact')
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(form?.date || '')
  const d = m && new Date(+m[1], +m[2] - 1, +m[3])
  if (!d || localDateKey(d) !== form.date) throw new Error('Pick a check-on date')
  if (form.date <= localDateKey(now)) throw new Error('Pick a date after today')
  return {
    contact_id: contactId,
    business_id: 'bay',
    credit_repair_check_on: form.date,
    credit_repair_note: String(form.note ?? '').trim().slice(0, 500) || null,
    credit_repair_set_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
  }
}

export async function saveCheckOn(row) {
  const { error } = await supabase.from('lead_details').upsert(row, { onConflict: 'contact_id' })
  if (error) throw error
}

// form { date, reason } -> the lead_snoozes row (Waiting).
export function buildWaiting(contactId, form, now = new Date()) {
  if (!contactId) throw new Error('Missing contact')
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(form?.date || '')
  const d = m && new Date(+m[1], +m[2] - 1, +m[3])
  if (!d || localDateKey(d) !== form.date) throw new Error('Pick the date they come back')
  if (form.date <= localDateKey(now)) throw new Error('Pick a date after today')
  const reason = String(form.reason ?? '').trim()
  if (!reason) throw new Error('Say why they are waiting')
  return { contact_id: contactId, until_date: form.date, reason: reason.slice(0, 2000) }
}

export async function saveWaiting(row) {
  const { error } = await supabase.from('lead_snoozes').insert(row)
  if (error) throw error
}

const CONTACT = 'contacts(name, phone, business_id, stage_key, last_touch_at)'

// -> { checkOns, waiting } source rows. A missing lead_details (0099 not
// applied yet) reads as none.
export async function loadParked(now = new Date()) {
  if (isDemoMode) return { checkOns: [], waiting: [] }
  const today = localDateKey(new Date(now))
  const [c, w] = await Promise.all([
    fetchAllSettled(() => supabase.from('lead_details')
      .select(`contact_id, credit_repair_check_on, credit_repair_note, credit_repair_set_at, ${CONTACT}`)
      .not('credit_repair_check_on', 'is', null).order('contact_id')),
    fetchAllSettled(() => supabase.from('lead_snoozes')
      .select(`id, contact_id, until_date, reason, created_at, ${CONTACT}`)
      .gte('until_date', today).order('id')),
  ])
  if (c.error && !isMissingTable(c.error)) throw c.error
  if (w.error) throw w.error
  return { checkOns: c.data || [], waiting: w.data || [] }
}

const parked = (stage) => /nurture/i.test(String(stage || ''))

// Source rows -> Today queue items (todayQueue.js shape).
// Check-ons: due ones (date on or before today, the lead still parked and not
// touched since the date) go in Due today and the Credit repair list; the
// rest only in the list. Waiting rows only in the Waiting list.
export function parkedItems({ checkOns, waiting, now = Date.now() } = {}) {
  const today = localDateKey(new Date(now))
  const out = []
  for (const r of checkOns || []) {
    const c = r.contacts || {}
    if (c.business_id && c.business_id !== 'bay') continue
    if (!parked(c.stage_key)) continue
    const on = r.credit_repair_check_on
    const touched = c.last_touch_at && localDateKey(new Date(c.last_touch_at)) >= on
    const due = on <= today && !touched
    const set = r.credit_repair_set_at ? daysBetween(r.credit_repair_set_at, now) : null
    out.push({
      key: `checkon:${r.contact_id}`,
      kind: 'call',
      list: 'credit_repair',
      group: due && on < today ? 'overdue' : 'today',
      book: 'bay',
      contactId: r.contact_id,
      name: c.name || '(no name)',
      why: due
        ? ['Credit repair check-in', set != null ? `(set ${set} days ago)` : null, r.credit_repair_note].filter(Boolean).join(' ')
        : [`Check on ${shortDate(on, now)}`, r.credit_repair_note].filter(Boolean).join(' · '),
      at: null,
      dueAt: new Date(`${on}T12:00:00`).getTime(),
      phone: c.phone || null,
      stage: c.stage_key ?? null,
      ...(due ? {} : { onlyIn: 'credit_repair' }),
      src: r,
    })
  }
  for (const r of waiting || []) {
    const c = r.contacts || {}
    if (c.business_id && c.business_id !== 'bay') continue
    out.push({
      key: `waiting:${r.id}`,
      kind: 'call',
      list: 'waiting',
      group: 'today',
      book: c.business_id || 'bay',
      contactId: r.contact_id,
      name: c.name || '(no name)',
      why: [`Back ${shortDate(r.until_date, now)}`, r.reason].filter(Boolean).join(' · '),
      at: null,
      dueAt: new Date(`${r.until_date}T12:00:00`).getTime(),
      phone: c.phone || null,
      stage: c.stage_key ?? null,
      onlyIn: 'waiting',
      src: r,
    })
  }
  return out
}

