// Call blocks: loading, saving and marking (tables from migration 0104). The
// rules are in callBlocks.js.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { fetchAll } from './fetchAll'
import { localDateKey } from './crmActions'
import { loadBadNumbers, dialSkips } from './badNumbers'
import { loadPartners } from './partners'
import { loadPicks, centralToday } from './opportunities'
import { loadOccasionSources } from './occasions'
import { loadSnoozes } from './snooze'
import { loadParked, parkedItems } from './leadDetails'
import { blockEnd, blockState } from './callBlocks'
import { todayWindow } from './calendarRail'

const COLUMNS =
  'id, business_id, starts_at, duration_min, focus_areas, push_google, status, items:call_block_items(id, contact_id, focus_area, reason, position, status, outcome, contact:contacts(name, phone))'
const isMissing = (e) => /call_block|save_call_block/.test(e?.message || '') && /does not exist|schema cache/.test(e?.message || '')
export const NOT_MIGRATED = 'Call blocks need a database update first (migration 0104).'
const plain = (e) => new Error(isMissing(e) ? NOT_MIGRATED : e.message)

const CHANGED = 'call-blocks:changed'
export const notifyCallBlocksChanged = () => window.dispatchEvent(new CustomEvent(CHANGED))
export function onCallBlocksChanged(fn) {
  window.addEventListener(CHANGED, fn)
  return () => window.removeEventListener(CHANGED, fn)
}

// Blocks starting in [from, to), soonest first. -> { data, error }
export async function fetchCallBlocks({ from, to }) {
  if (isDemoMode) return { data: [], error: null }
  return supabase.from('call_blocks').select(COLUMNS).gte('starts_at', from).lt('starts_at', to).order('starts_at').limit(500)
}

// Today's blocks, and a clock that ticks often enough to start and end them.
// A failed read keeps what was loaded; no blocks is a normal day.
export function useTodayBlocks() {
  const [state, setState] = useState({ blocks: [], now: Date.now() })
  const seq = useRef(0)
  const load = useCallback(async () => {
    const mine = ++seq.current
    const { data, error } = await fetchCallBlocks(todayWindow())
    if (mine === seq.current) setState((s) => ({ blocks: error ? s.blocks : data || [], now: Date.now() }))
  }, [])
  useEffect(() => {
    load()
    const tick = setInterval(() => setState((s) => ({ ...s, now: Date.now() })), 20_000)
    const off = onCallBlocksChanged(load)
    window.addEventListener('focus', load)
    return () => {
      seq.current = Infinity
      clearInterval(tick)
      off()
      window.removeEventListener('focus', load)
    }
  }, [load])
  return state
}

// Everything the fill rules read, for a block on dayKey. exceptId: the block
// being edited, whose own people don't count as busy. Ratings come from
// useLeadRatings, which already shares one copy.
export async function loadBlockSources(dayKey, exceptId = null) {
  const [y, m, d] = dayKey.split('-').map(Number)
  const tomorrow = localDateKey(new Date(Date.now() + 86_400_000))
  const picksOn = centralToday()
  const [contacts, dialRows, skipped, bad, partners, picks, occasions, snoozes, parked, sameDay] = await Promise.all([
    fetchAll(() => supabase.from('contacts').select('id, name, phone, person_stage, last_touch_at, last_activity_at').eq('business_id', 'bay').order('id')),
    fetchAll(() => supabase.from('v_dial_contacts').select('*').order('id')),
    fetchAll(() => supabase.from('dial_skips').select('contact_id').gte('until_date', tomorrow).order('contact_id')),
    loadBadNumbers(),
    loadPartners(),
    loadPicks({ since: picksOn }),
    loadOccasionSources(supabase, fetchAll),
    loadSnoozes(),
    loadParked(),
    fetchCallBlocks({ from: new Date(y, m - 1, d).toISOString(), to: new Date(y, m - 1, d + 1).toISOString() }),
  ])
  if (bad.error) throw bad.error
  if (sameDay.error) throw plain(sameDay.error)
  const { skips, badNumbers } = dialSkips(new Set(skipped.map((r) => r.contact_id)), bad.data, dialRows)
  const busy = new Set()
  for (const b of sameDay.data || []) {
    if (b.id === exceptId || blockState(b) === 'done') continue
    for (const i of b.items || []) if (i.status === 'queued') busy.add(i.contact_id)
  }
  const latest = (...ts) => ts.filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0] || null
  return {
    people: contacts.map((c) => ({ id: c.id, name: c.name, phone: c.phone, personStage: c.person_stage, lastTouchAt: latest(c.last_touch_at, c.last_activity_at) })),
    dialRows,
    partners,
    picks: picks.filter((p) => p.pick_date === picksOn && p.status === 'pending'),
    occasions,
    snoozes,
    skips,
    badNumbers,
    waiting: new Set(parkedItems(parked).filter((p) => p.list === 'waiting').map((p) => p.contactId)),
    busy,
  }
}

export async function saveCallBlock({ id = null, startsAt, durationMin, areas, pushGoogle, list }) {
  const { error } = await supabase.rpc('save_call_block', {
    p_id: id,
    p_starts_at: new Date(startsAt).toISOString(),
    p_duration_min: durationMin,
    p_focus_areas: areas,
    p_push_google: pushGoogle,
    p_items: list.map((i) => ({ contact_id: i.contactId, focus_area: i.area ?? null, reason: i.reason ?? null })),
  })
  if (error) throw plain(error)
  notifyCallBlocksChanged()
}

async function write(query) {
  const { error } = await query
  if (error) throw plain(error)
  notifyCallBlocksChanged()
}
// Starting early moves the block to now and keeps its length.
export const startBlock = (id) => write(supabase.from('call_blocks').update({ starts_at: new Date().toISOString() }).eq('id', id))
export const endBlock = (id) => write(supabase.from('call_blocks').update({ status: 'done' }).eq('id', id))
export const deleteBlock = (id) => write(supabase.from('call_blocks').delete().eq('id', id))
export const skipItem = (itemId) => write(supabase.from('call_block_items').update({ status: 'skipped' }).eq('id', itemId).eq('status', 'queued'))

// A call was logged: tick the person off a running block. On a block later
// today they come off the list, since they were already called.
export async function markCalled(contactId, outcome = null, now = Date.now()) {
  if (!contactId || isDemoMode) return
  const { data, error } = await fetchCallBlocks(todayWindow(new Date(now)))
  if (error) {
    if (isMissing(error)) return
    throw error
  }
  let changed = false
  for (const b of data || []) {
    if (b.status === 'done' || now >= blockEnd(b)) continue
    const item = (b.items || []).find((i) => i.contact_id === contactId && i.status === 'queued')
    if (!item) continue
    const running = new Date(b.starts_at).getTime() <= now
    const { error: err } = await supabase.from('call_block_items').update(running ? { status: 'done', outcome } : { status: 'removed' }).eq('id', item.id)
    if (err) throw err
    changed = true
  }
  if (changed) notifyCallBlocksChanged()
}
