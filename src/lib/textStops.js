// The STOP list (text_stops, 0106): numbers that asked not to be texted. One
// shared copy per page load, so every Text button asks the same list. Read by
// every login; changed by the owner only (RLS).
import { useEffect, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'
import { isMissingTable } from './loansData'
import { invokeCrmAction } from './writeback'
import { buildActionRequest, summarizeResult } from './crmActions'
import { smsHref } from './dialTexts'
import { stopCheck, textPhone } from './textOutbox'

export const NOT_MIGRATED = 'The STOP list needs database update 0106.'
const EMPTY = { rows: [], ready: false, loaded: false, error: null, stopped: () => false }
let state = EMPTY
let inFlight = null
const listeners = new Set()
const set = (next) => {
  state = next
  for (const l of listeners) l(state)
}

// -> { rows, ready, stopped }. Throws when the list can't be read. ready:
// false before migration 0106.
export async function loadStops() {
  if (isDemoMode) return EMPTY
  inFlight ||= (async () => {
    try {
      const { data, error } = await fetchAllSettled(() => supabase.from('text_stops').select('phone_digits, contact_id, created_at, contacts(name)').order('phone_digits'))
      if (error && !isMissingTable(error)) throw error
      const rows = data || []
      set({ rows, ready: !error, loaded: true, error: null, stopped: stopCheck(rows) })
      return state
    } catch (e) {
      // What was known stays known.
      set({ ...state, loaded: true, error: e })
      throw e
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

export function useTextStops() {
  const [s, setS] = useState(state)
  useEffect(() => {
    listeners.add(setS)
    setS(state)
    if (!state.loaded) loadStops().catch(() => {})
    return () => listeners.delete(setS)
  }, [])
  return s
}

// smsHref, or null for someone on the STOP list.
export function useSmsHref() {
  const { stopped } = useTextStops()
  return (phone, body, contactId = null) => (stopped(phone, contactId) ? null : smsHref(phone, body))
}

// Adds or lifts a STOP, drops any text waiting for that number, and leaves a
// CRM note. -> { warning } (the list saved, the rest didn't). Throws when the
// list itself didn't save.
export async function setStop(on, { phone, contactId = null, book = 'bay' }) {
  if (isDemoMode) throw new Error('Demo mode keeps nothing')
  const to = textPhone(phone)
  if (!to) throw new Error('Enter a 10-digit phone number')
  const digits = to.slice(-10)
  // Lifting it for a person lifts every number the list holds for them.
  const calls = on
    ? [supabase.from('text_stops').upsert({ phone_digits: digits, contact_id: contactId }, { onConflict: 'phone_digits', ignoreDuplicates: !contactId })]
    : [supabase.from('text_stops').delete().eq('phone_digits', digits), ...(contactId ? [supabase.from('text_stops').delete().eq('contact_id', contactId)] : [])]
  for (const { error } of await Promise.all(calls)) if (error) throw isMissingTable(error) ? new Error(NOT_MIGRATED) : error
  const warnings = []
  if (on) {
    const drop = (col, v) => supabase.from('text_outbox').update({ status: 'skipped', skip_reason: 'stop' }).eq(col, v).eq('status', 'waiting')
    for (const { error } of await Promise.all([drop('to_phone_e164', to), ...(contactId ? [drop('contact_id', contactId)] : [])])) {
      if (error) warnings.push("a text already waiting couldn't be removed")
    }
  }
  await loadStops().catch(() => warnings.push("the list didn't reload"))
  if (contactId) {
    const res = await invokeCrmAction(buildActionRequest({ action: 'add_note', contactId, body: on ? 'Asked not to be texted. Added to the STOP list in Sales OS.' : 'Okay to text again. Taken off the STOP list in Sales OS.' }))
    if (summarizeResult(res, book).tone !== 'ok') warnings.push("the CRM note didn't save")
  }
  window.dispatchEvent(new Event('today:changed'))
  return { warning: warnings.length ? [...new Set(warnings)].join(', and ') : null }
}

// Test hook.
export const resetStops = () => { state = EMPTY; inFlight = null }
