// Today's replies: v_reply_candidates and the automated-sender list, reloaded
// after any CRM write (crm-action:done), after a Today change (today:changed),
// on focus, and each minute while the page is visible.
// Owner only: replies are Chandler's, so any other role (the assistant, or no
// role yet) gets [] and reads nothing; demo mode reads nothing too.
// One load at a time: a reload asked for during a load runs once after it, so
// the newest data still lands. Nothing is set after unmount.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { useAuth } from '../context/AuthContext'
import { repliesFrom } from './replies'

const NONE = []

export function useReplies() {
  const { role } = useAuth() || {}
  const enabled = !isDemoMode && role === 'owner'
  const [rows, setRows] = useState(NONE)
  const alive = useRef(true)
  const busy = useRef(false)
  const again = useRef(false)

  const load = useCallback(async () => {
    if (!enabled) return
    if (busy.current) {
      again.current = true
      return
    }
    busy.current = true
    try {
      do {
        again.current = false
        const [cands, senders] = await Promise.all([
          supabase.from('v_reply_candidates').select('*').order('occurred_at', { ascending: false }).limit(200),
          supabase.from('settings').select('value').eq('key', 'automated_senders').maybeSingle(),
        ])
        if (!alive.current) return
        // A failed read keeps what was shown.
        if (!cands.error) setRows(repliesFrom(cands.data, { blocklist: senders.data?.value?.addresses || [] }))
      } while (again.current && alive.current)
    } catch {
      // A thrown read (network down) keeps what was shown; the next event or
      // minute tick tries again.
    } finally {
      busy.current = false
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) return undefined
    alive.current = true
    load()
    const tick = () => document.visibilityState === 'visible' && load()
    const id = setInterval(tick, 60_000)
    window.addEventListener('crm-action:done', load)
    window.addEventListener('today:changed', load)
    window.addEventListener('focus', load)
    return () => {
      alive.current = false
      clearInterval(id)
      window.removeEventListener('crm-action:done', load)
      window.removeEventListener('today:changed', load)
      window.removeEventListener('focus', load)
    }
  }, [enabled, load])

  return enabled ? rows : NONE
}
