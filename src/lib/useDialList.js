// Data for the dial list: v_dial_contacts (paged), today's "Not today" skips
// and flagged bad numbers (badNumbers.js). Reloads after any CRM write
// (crm-action:done), after a bad number is flagged, on window focus, and
// every minute so "later today" items come due on time.
// skips = Not today + contacts whose number is still flagged (dialSkips), so
// every list built from it passes over a bad number; badNumbers is that second
// part alone (Today drops their calls). The two are kept apart in state so
// undoing a Not today never brings back a bad number. badNumbers can hold ids
// with no dial row (a flag saved with no number applies to any number).
// Loads can overlap (crm-action:done and the flag event fire close together):
// only the latest one started sets state, so an older read taken before a
// flag saved can't drop it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'
import { localDateKey } from './crmActions'
import { loadBadNumbers, dialSkips, BAD_NUMBER_EVENT } from './badNumbers'

export function useDialList() {
  const [state, setState] = useState({ rows: [], notToday: new Set(), flags: [], loading: !isDemoMode, error: null, badNumbersError: null, now: Date.now() })

  const seq = useRef(0)

  const load = useCallback(async () => {
    if (isDemoMode) return
    const mine = ++seq.current
    // A skip hides the lead while until_date is after today.
    const tomorrow = localDateKey(new Date(Date.now() + 86_400_000))
    const [v, s, b] = await Promise.all([
      fetchAllSettled(() => supabase.from('v_dial_contacts').select('*').order('id')),
      supabase.from('dial_skips').select('contact_id').gte('until_date', tomorrow),
      loadBadNumbers(),
    ])
    if (mine !== seq.current) return
    const error = v.error || s.error
    // A failed bad_numbers read keeps the flags already loaded and shows as
    // badNumbersError only: it must not hold back the list (Workbench waits on
    // error being null before it saves the day's order).
    setState((st) => ({
      rows: error ? st.rows : v.data || [],
      notToday: error ? st.notToday : new Set((s.data || []).map((r) => r.contact_id)),
      flags: b.error ? st.flags : b.data,
      loading: false,
      error: error ? error.message : null,
      badNumbersError: b.error ? b.error.message : null,
      now: Date.now(),
    }))
  }, [])

  // A flag just saved: merge it now, then reload.
  const onFlagged = useCallback(
    (e) => {
      const { contactId, phoneDigits = null } = e?.detail || {}
      if (contactId) {
        setState((st) => ({ ...st, flags: [...st.flags.filter((f) => f.contact_id !== contactId), { contact_id: contactId, phone_digits: phoneDigits }] }))
      }
      load()
    },
    [load],
  )

  useEffect(() => {
    load()
    const tick = setInterval(() => setState((st) => ({ ...st, now: Date.now() })), 60_000)
    window.addEventListener('crm-action:done', load)
    window.addEventListener(BAD_NUMBER_EVENT, onFlagged)
    window.addEventListener('focus', load)
    return () => {
      clearInterval(tick)
      window.removeEventListener('crm-action:done', load)
      window.removeEventListener(BAD_NUMBER_EVENT, onFlagged)
      window.removeEventListener('focus', load)
    }
  }, [load, onFlagged])

  // "Not today": off the list until tomorrow.
  const skipToday = useCallback(async (contactId) => {
    const tomorrow = localDateKey(new Date(Date.now() + 86_400_000))
    setState((st) => ({ ...st, notToday: new Set([...st.notToday, contactId]) }))
    await supabase.from('dial_skips').upsert({ contact_id: contactId, until_date: tomorrow }, { onConflict: 'user_id,contact_id' })
  }, [])

  // Undo a "Not today" (Workbench's Z). A flagged bad number stays skipped.
  const unskip = useCallback(async (contactId) => {
    setState((st) => {
      const notToday = new Set(st.notToday)
      notToday.delete(contactId)
      return { ...st, notToday }
    })
    await supabase.from('dial_skips').delete().eq('contact_id', contactId)
  }, [])

  const { rows, notToday, flags, loading, error, badNumbersError, now } = state
  const { skips, badNumbers } = useMemo(() => dialSkips(notToday, flags, rows), [notToday, flags, rows])

  return { rows, skips, badNumbers, loading, error, badNumbersError, now, reload: load, skipToday, unskip }
}
