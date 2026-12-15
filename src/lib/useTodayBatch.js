// Today's batch state (todayBatch.js) as a hook: what's saved in this
// browser, its resolution against the visible queue, the rows hidden while a
// snooze is in flight, and finishing rows.
//
// - Nothing is resolved or saved until the data is ready the first time: a
//   half-loaded queue would form, and save, the wrong batch. After that, a
//   reload that fails (ready false again) keeps showing the last batch
//   (stale) without resolving or saving.
// - finishKeys reads the latest state from a ref and writes it back at once,
//   so a finish that lands late (after an await) or several in a row compose
//   instead of overwriting each other. A saved state from another day is
//   never the base: a finish before the first load starts today fresh.
// - pending: keys hidden at once on Snooze. A key leaves when the snoozes
//   reload with it snoozed (never while its snooze is still in flight), or
//   when the snooze fails.
//
// items: queueItems() rows; snoozes: queue_snoozes rows; view: 'main' or a
// saved-list key; day: YYYY-MM-DD; now: ms.
import { useEffect, useMemo, useRef, useState } from 'react'
import { visibleQueue, doneKey, isFileDoneKey } from './todayQueue'
import { resolveBatch, markDone, loadBatchState, saveBatchState } from './todayBatch'
import { isSnoozed } from './snooze'

const fresh = (day) => ({ day, done: [], views: {} })

export function useTodayBatch({ ready = false, items, snoozes, view = 'main', day, now = Date.now() }) {
  const list = view === 'main' ? null : view
  const [batchState, setBatchState] = useState(loadBatchState)
  const savedJson = useRef(JSON.stringify(batchState ?? null))
  const latest = useRef(null)
  const [lines, setLines] = useState([])

  const done = useMemo(() => new Set(batchState?.day === day && Array.isArray(batchState.done) ? batchState.done : []), [batchState, day])
  const visible = useMemo(() => visibleQueue(items, { list, snoozes, done, now }), [items, list, snoozes, done, now])
  const r = useMemo(() => (ready ? resolveBatch(visible, batchState, day, view) : null), [ready, visible, batchState, day, view])

  // The latest state finishKeys builds on.
  latest.current = r?.state || (batchState?.day === day ? batchState : null) || fresh(day)

  // Done marks only grow: a same-day state keeps every done key already held.
  const merge = (prev, s) => (prev?.day === s.day && Array.isArray(prev.done) ? { ...s, done: [...new Set([...prev.done, ...s.done])] } : s)
  const keep = (s) => {
    const m = merge(latest.current, s)
    latest.current = m
    savedJson.current = JSON.stringify(m)
    setBatchState((prev) => merge(prev, m))
    saveBatchState(m)
  }

  // Save a batch that formed or changed. Keyed on the serialized state, so
  // saving it back (which resolves to the same state) doesn't loop.
  const resolvedJson = r ? JSON.stringify(r.state) : null
  useEffect(() => {
    if (!resolvedJson || resolvedJson === savedJson.current) return
    const s = merge(latest.current, JSON.parse(resolvedJson))
    savedJson.current = JSON.stringify(s)
    latest.current = s
    setBatchState((prev) => merge(prev, s))
    saveBatchState(s)
  }, [resolvedJson])

  // The last good resolution per view, shown while a later reload has failed.
  const lastGood = useRef(new Map())
  if (r) lastGood.current.set(view, r)
  const shown = r || lastGood.current.get(view) || null
  const stale = !r && !!shown

  // keys: done marks (doneKey()); finishItems takes the rows themselves.
  const finishKeys = (keys, line = null) => {
    let s = latest.current
    if (s?.day !== day) s = fresh(day)
    for (const k of keys) {
      s = markDone(s, k)
      // A call's mark carries its try (k = key@try); its row leaves every batch by key.
      const key = String(k).split('@')[0]
      if (key !== k) s = { ...markDone(s, key), done: s.done }
    }
    keep(s)
    if (line) setLines((l) => [...l, line])
    window.dispatchEvent(new Event('today:changed'))
  }
  const finishItems = (rows, line = null) => finishKeys(rows.map(doneKey), line)
  // A logged call clears every call row for that person (an Up Next row, a
  // cadence step, a quiet deal, a past-client pick). -> how many rows.
  const itemsRef = useRef(items)
  itemsRef.current = items
  const clearContact = (contactId, line = null) => {
    const rows = (itemsRef.current || []).filter((i) => i.kind === 'call' && contactId && i.contactId === contactId)
    // None: the caller decides (Today's sheet finishes its own row).
    if (rows.length) finishItems(rows, line)
    return rows.length
  }

  const [pending, setPending] = useState(() => new Set())
  const snoozing = useRef(new Set())
  useEffect(() => {
    const byKey = new Map((snoozes || []).map((sn) => [sn.item_key, sn]))
    const at = Date.now()
    setPending((p) => {
      const left = [...p].filter((k) => snoozing.current.has(k) || !isSnoozed(byKey.get(k), at))
      return left.length === p.size ? p : new Set(left)
    })
  }, [snoozes])
  // -> false when this row's snooze is already in flight.
  const startSnooze = (key) => {
    if (snoozing.current.has(key)) return false
    snoozing.current.add(key)
    setPending((p) => new Set([...p, key]))
    return true
  }
  const endSnooze = (key, ok) => {
    snoozing.current.delete(key)
    if (!ok) setPending((p) => (p.has(key) ? new Set([...p].filter((k) => k !== key)) : p))
  }

  // One local Done per row at a time.
  const finishing = useRef(new Set())
  const startLocal = (key) => {
    if (finishing.current.has(key)) return false
    finishing.current.add(key)
    return true
  }
  const endLocal = (key) => finishing.current.delete(key)

  const batch = shown ? shown.batch.filter((i) => !pending.has(i.key) && !done.has(doneKey(i))) : []
  const left = shown ? visible.filter((i) => !pending.has(i.key)).length : 0
  return {
    ready: !!shown,
    stale,
    batch,
    n: shown?.n ?? 0,
    left,
    doneCount: done.size,
    filesDone: [...done].filter(isFileDoneKey).length,
    lines,
    pending,
    finishKeys,
    finishItems,
    clearContact,
    startSnooze,
    endSnooze,
    startLocal,
    endLocal,
  }
}
