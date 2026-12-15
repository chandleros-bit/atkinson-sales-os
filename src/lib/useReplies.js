// Today's replies: v_reply_candidates (minus automated senders) and the
// queue_snoozes rows that hide done and snoozed ones. One shared store for the
// page (Today) and the sidebar badge, like usePriorityQueue: one poller and
// one set of window listeners, started by the first owner subscriber and
// stopped when the last one leaves. It reloads after any CRM write
// (crm-action:done), after a Today change (today:changed), on focus, and each
// minute while the page is visible.
// Owner only: replies are Chandler's, so any other role (the assistant, or no
// role yet) gets [] / 0 and reads nothing; demo mode reads nothing too.
// One load at a time: a reload asked for during a load runs once after it, so
// the newest data still lands. A failed or thrown read keeps what was shown.
// Nothing is set after the last subscriber leaves, and the store is cleared
// then, so the next user never sees the last one's rows.
import { useCallback, useSyncExternalStore } from 'react'
import { supabase, isDemoMode } from './supabase'
import { useAuth } from '../context/AuthContext'
import { repliesFrom } from './replies'
import { loadSnoozes, isSnoozed } from './snooze'

const NONE = []
const EMPTY = { rows: NONE, snoozes: null, loaded: false }

let store = EMPTY
const subs = new Set()
const active = new Set() // subscribers that are allowed to read (the owner's)
let timer = null
let gen = 0
let busy = false
let again = false

const setStore = (patch) => {
  store = { ...store, ...patch }
  subs.forEach((fn) => fn())
}

async function load() {
  if (busy) {
    again = true
    return
  }
  busy = true
  const mine = gen
  try {
    do {
      again = false
      const [cands, senders, snoozes] = await Promise.all([
        supabase.from('v_reply_candidates').select('*').order('occurred_at', { ascending: false }).limit(200),
        supabase.from('settings').select('value').eq('key', 'automated_senders').maybeSingle(),
        loadSnoozes().then((r) => r, () => undefined),
      ])
      if (mine !== gen) return
      const patch = { loaded: true }
      if (!cands.error) patch.rows = repliesFrom(cands.data, { blocklist: senders.data?.value?.addresses || [] })
      if (snoozes) patch.snoozes = snoozes
      setStore(patch)
    } while (again && mine === gen)
  } catch {
    // A thrown read (network down) keeps what was shown; the next event or
    // minute tick tries again.
  } finally {
    if (mine === gen) busy = false
  }
}

const tick = () => document.visibilityState === 'visible' && load()
const EVENTS = ['crm-action:done', 'today:changed', 'focus']

function start() {
  load()
  timer = setInterval(tick, 60_000)
  EVENTS.forEach((e) => window.addEventListener(e, load))
}

function stop() {
  clearInterval(timer)
  timer = null
  EVENTS.forEach((e) => window.removeEventListener(e, load))
  gen += 1
  busy = false
  again = false
  store = EMPTY
}

// Tests only: drop everything, as if no one had ever subscribed.
export function resetRepliesStore() {
  if (timer) stop()
  active.clear()
  subs.clear()
  gen += 1
  busy = false
  again = false
  store = EMPTY
}

function useStore(enabled) {
  const subscribe = useCallback(
    (fn) => {
      subs.add(fn)
      if (enabled) {
        active.add(fn)
        if (active.size === 1) start()
      }
      return () => {
        subs.delete(fn)
        if (active.delete(fn) && active.size === 0) stop()
      }
    },
    [enabled],
  )
  return useSyncExternalStore(subscribe, () => store)
}

function useEnabled() {
  const { role } = useAuth() || {}
  return !isDemoMode && role === 'owner'
}

export function useReplies() {
  const enabled = useEnabled()
  const snap = useStore(enabled)
  return enabled ? snap.rows : NONE
}

// How many replies still wait on him in this view ('all' | 'bay' | 'mpg'):
// done and snoozed ones are left out (Done is a snooze far in the future).
// 0 until the snoozes have loaded, so the badge never flashes a count that
// the first read then takes back.
export function useReplyCount(biz = 'all') {
  const enabled = useEnabled()
  const snap = useStore(enabled)
  if (!enabled || !snap.snoozes) return 0
  const byKey = new Map(snap.snoozes.map((s) => [s.item_key, s]))
  return snap.rows.filter((r) => (biz === 'all' || r.business_id === biz) && !isSnoozed(byKey.get(`reply:${r.id}`))).length
}
