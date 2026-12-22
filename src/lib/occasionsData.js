// Loads birthdays and closing anniversaries for Home and the record page, and
// saves a birthday (contact_extras, 0103). The rules are in occasions.js.
import { useCallback, useEffect, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { fetchAll } from './fetchAll'
import { friendlyError } from './friendlyError'
import { isMissingTable } from './loansData'
import { chicagoDateKey } from './briefingTime'
import { loadOccasionSources, parseBirthday, peopleFrom, upcomingOccasions, CHIP_DAYS, WEEK_DAYS } from './occasions'

export const NOT_MIGRATED = 'Birthdays need database update 0103.'
const EMPTY = { closings: [], properties: [], loans: [], extras: [], birthdaysReady: true }

// contactId null: everyone. -> { sources, loading, error, reload }
function useSources(contactId, enabled) {
  const [state, setState] = useState({ sources: EMPTY, loading: enabled && !isDemoMode, error: null, forId: contactId })
  const [bump, setBump] = useState(0)
  const reload = useCallback(() => setBump((n) => n + 1), [])
  // A touch logged anywhere can mark today's occasion as reached.
  useEffect(() => {
    window.addEventListener('crm-action:done', reload)
    return () => window.removeEventListener('crm-action:done', reload)
  }, [reload])
  useEffect(() => {
    if (!enabled || isDemoMode) return undefined
    let alive = true
    loadOccasionSources(supabase, fetchAll, contactId).then(
      (sources) => alive && setState({ sources, loading: false, error: null, forId: contactId }),
      (e) => alive && setState({ sources: EMPTY, loading: false, error: friendlyError(e), forId: contactId }),
    )
    return () => {
      alive = false
    }
  }, [contactId, enabled, bump])
  // Never show the last person's dates while the next one loads.
  if (state.forId !== contactId) return { sources: EMPTY, loading: enabled, error: null, reload }
  return { ...state, reload }
}

// Home: this week's, split by kind, and how many birthdays are on file.
export function useOccasions({ enabled = true } = {}) {
  const { sources, loading, error } = useSources(null, enabled)
  const rows = upcomingOccasions(sources, { days: WEEK_DAYS })
  return {
    loading,
    error,
    birthdays: rows.filter((o) => o.kind === 'birthday'),
    anniversaries: rows.filter((o) => o.kind === 'anniversary'),
    birthdaysOnFile: sources.extras.length,
  }
}

// The record page: one person's birthday, closing date and chips (14 days).
export function useContactDates(contactId, enabled = true) {
  const { sources, loading, error, reload } = useSources(contactId, enabled && !!contactId)
  const p = peopleFrom(sources).get(contactId)
  // -> an error string, or null when saved.
  const save = async (text) => {
    if (isDemoMode) return 'Not saved: demo mode keeps nothing'
    let row
    try {
      row = parseBirthday(text, chicagoDateKey())
    } catch (e) {
      return `Not saved: ${e.message}`
    }
    const { error: err } = await supabase
      .from('contact_extras')
      .upsert({ contact_id: contactId, business_id: 'bay', ...row, updated_at: new Date().toISOString() }, { onConflict: 'contact_id' })
    if (err) return isMissingTable(err) ? NOT_MIGRATED : friendlyError(err)
    reload()
    return null
  }
  return { loading, error, birthday: p?.birthday || null, closedOn: p?.closedOn || null, chips: upcomingOccasions(sources, { days: CHIP_DAYS }), save }
}
