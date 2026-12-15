// Snooze on Today (spec 2026-12-10 Today, section 6). One place to ask "is
// this snoozed": queue_snoozes. A call snoozed to another day also writes
// dial_skips (so the dial list agrees), and a file writes its work_items row
// as waiting with a check-back day, the way Workbench's Files did.
import { supabase, isDemoMode } from './supabase'
import { localDateKey, offWeekend } from './crmActions'
import { saveWorkItem } from './workItems'
import { fetchAllSettled } from './fetchAll'

export const SNOOZE_CHOICES = [
  { key: 'later', label: 'Later today' },
  { key: 'tomorrow', label: 'Tomorrow morning' },
  { key: 'next_week', label: 'Next week' },
  { key: 'pick', label: 'Pick a date' },
]

const addDays = (d, n) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
const at9 = (d) => {
  const x = new Date(d)
  x.setHours(9, 0, 0, 0)
  return x
}
// 9:00 local on a YYYY-MM-DD day.
const at9OfKey = (key) => at9(new Date(`${key}T12:00:00`))

export function snoozeUntil(choice, now = new Date(), picked) {
  const n = new Date(now)
  if (choice === 'later') return new Date(n.getTime() + 3 * 3_600_000)
  // The owner's weekend rule: a Saturday or Sunday lands on Monday.
  if (choice === 'tomorrow') return at9OfKey(offWeekend(addDays(n, 1)))
  if (choice === 'next_week') return at9(addDays(n, (8 - n.getDay()) % 7 || 7))
  // A date the user picked stays as picked, weekend or not.
  if (choice === 'pick') {
    if (!picked) throw new Error('Pick a date')
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(picked)
    const d = m && new Date(+m[1], +m[2] - 1, +m[3])
    const real = d && localDateKey(d) === picked
    if (!real || picked < localDateKey(n)) throw new Error('Pick a date from today on')
    return at9OfKey(picked)
  }
  throw new Error(`Unknown snooze: ${choice}`)
}

export const isSnoozed = (row, now = Date.now()) => !!row && new Date(row.until).getTime() > now
export const snoozeTag = (count) => (count >= 3 ? `snoozed ${count}x` : null)

// dial_skips hides a lead while until_date is after today, so the day it
// comes back is the until_date.
export function sideWrites(item, until, now = new Date()) {
  const day = localDateKey(new Date(until))
  if (day <= localDateKey(new Date(now))) return {}
  // Only a dial-list row (contact:<id>); a quiet deal or a pick isn't on it.
  if (item.kind === 'call' && item.contactId && String(item.key || '').startsWith('contact:')) return { dialSkip: day }
  if (item.kind === 'file' && item.src?.key) return { workItem: { status: 'waiting', check_back_on: day } }
  return {}
}

export async function loadSnoozes() {
  if (isDemoMode) return []
  // item_key is unique per user (RLS), so it is a stable page order.
  const { data, error } = await fetchAllSettled(() => supabase.from('queue_snoozes').select('item_key, until, count').order('item_key'))
  if (error) throw error
  return data || []
}

// current: this item's queue_snoozes row, if any.
// -> { until, count } on success; { until, count, error } when the snooze row
// saved but a side write (dial_skips / work_items) failed; { error } when the
// snooze row itself failed. Demo mode writes nothing.
export async function snoozeItem(item, choice, { picked, current = null, now = new Date() } = {}) {
  let until
  try {
    until = snoozeUntil(choice, now, picked)
  } catch (e) {
    return { error: e }
  }
  const count = (current?.count || 0) + 1
  if (isDemoMode) return { until, count }
  const { error } = await supabase
    .from('queue_snoozes')
    .upsert({ item_key: item.key, until: until.toISOString(), count, updated_at: new Date(now).toISOString() }, { onConflict: 'user_id,item_key' })
  if (error) return { error }
  const side = sideWrites(item, until, now)
  let sideError = null
  try {
    if (side.dialSkip) {
      const r = await supabase.from('dial_skips').upsert({ contact_id: item.contactId, until_date: side.dialSkip }, { onConflict: 'user_id,contact_id' })
      sideError ||= r?.error || null
    }
    if (side.workItem) {
      const r = await saveWorkItem(item.src, side.workItem)
      sideError ||= r?.error || null
    }
  } catch (e) {
    sideError ||= e
  }
  return sideError ? { until, count, error: sideError } : { until, count }
}
