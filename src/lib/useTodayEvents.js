// Today's calendar: both Outlook calendars (calendar_events) plus calls and
// meetings scheduled in the app (contact events) and call blocks, unfiltered. Shared by the
// Today agenda card and Home's Up next. Reloads in place after an in-app save.
import { useEffect, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { liveEvents } from './calendar'
import { fetchContactEvents, toCalendarEvent, onContactEventsChanged } from './contactEvents'
import { fetchCallBlocks, onCallBlocksChanged } from './callBlocksData'
import { blockEvent } from './callBlocks'
import { todayWindow } from './calendarRail'
import { demoCalendarEvents } from './demoData'
import { friendlyError } from './friendlyError'

export { todayWindow }

// -> { rows, loading, error }
export function useTodayEvents() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(!isDemoMode)
  const [error, setError] = useState(null)
  const [osBump, setOsBump] = useState(0)
  useEffect(() => onContactEventsChanged(() => setOsBump((n) => n + 1)), [])
  useEffect(() => onCallBlocksChanged(() => setOsBump((n) => n + 1)), [])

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
        const [{ data, error: err }, osRes, blockRes] = await Promise.all([
          supabase
            .from('calendar_events')
            .select('id, source_account, title, starts_at, ends_at, is_all_day, location')
            .gte('starts_at', from)
            .lt('starts_at', to)
            .order('starts_at', { ascending: true }),
          fetchContactEvents({ from, to }),
          fetchCallBlocks({ from, to }),
        ])
        if (!alive) return
        if (err) setError(err.message)
        // Our own events never block the Outlook ones: a failed read shows none.
        else setRows([...liveEvents(data), ...(osRes.data || []).map(toCalendarEvent), ...(blockRes.data || []).map((b) => blockEvent(b))])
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
