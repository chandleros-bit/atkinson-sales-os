// Bad number (owner decision in Plan 4): logging Bad number flags the
// contact's number in bad_numbers (migration 0089, owner-only), so the dial
// list, the Dialer and Today skip the contact. The flag keeps the last 10
// digits of the number that was bad; once the contact's number changes, the
// flag no longer applies. phone_digits null: the number was unknown at flag
// time, so the flag covers whatever number the contact has.
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'

// Fired after a flag saves, so useDialList reloads without waiting for the
// next focus (the crm-action:done reload can land before the flag does).
// detail: { contactId, phoneDigits }, so the hook can merge it right away.
export const BAD_NUMBER_EVENT = 'bad-number:flagged'

// The last (up to) 10 digits; null only when there are none. A short number
// still gets its digits, so its flag stops applying once the number is fixed
// (null would mean "any number" and never lift).
export function phoneDigits(raw) {
  const d = String(raw ?? '').replace(/\D/g, '')
  return d ? d.slice(-10) : null
}

// Flag only a clean Bad number log by the owner: not on an error or partial
// result, and not for the assistant (her outcome is a note; bad_numbers is
// owner-only). summary: summarizeResult's { tone }.
export function shouldFlagBadNumber({ outcome, role, summary }) {
  return outcome === 'bad_number' && role !== 'assistant' && summary?.tone === 'ok'
}

export function isBadNumber(flag, phone) {
  if (!flag) return false
  return flag.phone_digits == null || flag.phone_digits === phoneDigits(phone)
}

// phoneOf(contactId): the contact's current phone.
export function badNumberIds(flags, phoneOf) {
  const ids = new Set()
  for (const f of flags || []) if (isBadNumber(f, phoneOf(f.contact_id))) ids.add(f.contact_id)
  return ids
}

// What useDialList hands out as skips: today's "Not today" ids (dial_skips)
// plus contacts whose number is still flagged against their row's current
// phone. Kept apart so undoing a Not today never un-skips a bad number.
// -> { badNumbers, skips } (Sets of contact ids).
export function dialSkips(notToday, flags, rows) {
  const phoneById = new Map((rows || []).map((r) => [r.id, r.phone]))
  const badNumbers = badNumberIds(flags, (id) => phoneById.get(id))
  return { badNumbers, skips: new Set([...(notToday || []), ...badNumbers]) }
}

// -> { error } (null on success). Never throws. Demo mode writes nothing.
export async function flagBadNumber(contactId, phone) {
  if (isDemoMode) return { error: null }
  const digits = phoneDigits(phone)
  try {
    const { error } = await supabase
      .from('bad_numbers')
      .upsert({ contact_id: contactId, phone_digits: digits, flagged_at: new Date().toISOString() }, { onConflict: 'user_id,contact_id' })
    if (!error && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(BAD_NUMBER_EVENT, { detail: { contactId, phoneDigits: digits } }))
    return { error: error || null }
  } catch (e) {
    return { error: e }
  }
}

// -> { data, error }, like fetchAllSettled. Demo mode: no flags.
export async function loadBadNumbers() {
  if (isDemoMode) return { data: [], error: null }
  // contact_id is unique per user (RLS), so it is a stable page order.
  const { data, error } = await fetchAllSettled(() => supabase.from('bad_numbers').select('contact_id, phone_digits').order('contact_id'))
  return error ? { data: null, error } : { data: data || [], error: null }
}
