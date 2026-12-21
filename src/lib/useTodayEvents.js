// Today's calendar: both Outlook calendars (calendar_events) plus calls and
// meetings scheduled in the app (contact events), unfiltered. Shared by the
// Today agenda card and Home's Up next. Reloads in place after an in-app save.
import { useEffect, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { liveEvents } from './calendar'
import { fetchContactEvents, toCalendarEvent, onContactEventsChanged } from './contactEvents'
import { demoCalendarEvents } from './demoData'
import { friendlyError } from './friendlyError'

// Today's window: [midnight, tomorrow midnight) in local time, sent as ISO.
export function todayWindow(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const end = new Date(start.getTime() + 86_400_000)
  return { from: start.toISOString(), to: end.toISOString() }
}

// -> { rows, loading, error }
export function useTodayEvents() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(!isDemoMode)
  const [error, setError] = useState(null)
  const [osBump, setOsBump] = useState(0)
  useEffect(() => onContactEventsChanged(() => setOsBump((n) => n + 1)), [])

  useEffect(() => {
    if (isDemoMode) {
      setRows(demoCalendarEvents())
      setLoading(false)
      return
    }
    let alive = true
    ;(async () => {
      if (!osBump) setLoading(true)
      setError(null)
      try {
        const { from, to } = todayWindow()
        const [{ data, error: err }, osRes] = await Promise.all([
          supabase
            .from('calendar_events')
            .select('id, source_account, title, starts_at, ends_at, is_all_day, location')
            .gte('starts_at', from)
            .lt('starts_at', to)
            .order('starts_at', { ascending: true }),
          fetchContactEvents({ from, to }),
        ])
        if (!alive) return
        if (err) setError(err.message)
        // Our own events never block the Outlook ones: a failed read shows none.
        else setRows([...liveEvents(data), ...(osRes.data || []).map(toCalendarEvent)])
      } catch (e) {
        if (alive) setError(friendlyError(e))
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [osBump])

  return { rows, loading, error }
}
