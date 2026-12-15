// Batches of 10 (spec 2026-12-10 Today, section 3). Pure. state:
//   { day, done, views: { [view]: { n, keys, seen } } }
// A view is the main queue or one saved list; each has its own batch slot, so
// switching lists and back returns the same batch. done is shared by all views.
//   keys: the view's current batch, stored in display order.
//   seen: every key present when that batch formed. It resets with each new
//         batch, so an urgent item that was snoozed at formation counts as an
//         arrival when it returns.
// An item that leaves the batch (snoozed, or done elsewhere) is pruned from
// keys and waits for the next batch.
// visible: visibleQueue() output (already ordered, done and snoozed removed).
import { GROUP_RANK } from './todayQueue'

export const BATCH_SIZE = 10

const fresh = (day) => ({ day, done: [], views: {} })
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const rankOf = (item) => GROUP_RANK[item.group] ?? 99

// A stored state is only trusted when it is for today and has the current
// shape; anything else (old shape, hand-edited, half-written) starts over.
function usable(state, day) {
  if (!isObj(state) || state.day !== day) return null
  if (!Array.isArray(state.done) || !isObj(state.views)) return null
  return state
}

function usableView(v) {
  if (!isObj(v) || !Array.isArray(v.keys) || !Array.isArray(v.seen)) return { n: 0, keys: [], seen: [] }
  return { n: Number.isFinite(v.n) ? v.n : 0, keys: v.keys, seen: v.seen }
}

export function resolveBatch(visible, state, day, view = 'main') {
  const s = usable(state, day) || fresh(day)
  const v = usableView(s.views[view])
  const byKey = new Map(visible.map((i) => [i.key, i]))
  let keys = v.keys.filter((k) => byKey.has(k))
  let seen = v.seen
  let n = v.n
  if (keys.length) {
    const inBatch = new Set(keys)
    const seenSet = new Set(seen)
    const arrivals = visible.filter((i) => i.urgent && !inBatch.has(i.key) && !seenSet.has(i.key))
    // Top of their group. Walk backwards so arrivals keep their visible order.
    for (const a of [...arrivals].reverse()) {
      const at = keys.findIndex((k) => rankOf(byKey.get(k)) >= rankOf(a))
      keys.splice(at === -1 ? keys.length : at, 0, a.key)
    }
    seen = [...seen, ...arrivals.map((i) => i.key)]
  } else if (visible.length) {
    keys = visible.slice(0, BATCH_SIZE).map((i) => i.key)
    seen = visible.map((i) => i.key)
    n += 1
  }
  const batch = keys.map((k) => byKey.get(k))
  // doneCount counts items cleared from Today in this browser today (all views).
  return {
    state: { day, done: s.done, views: { ...s.views, [view]: { n, keys, seen } } },
    batch,
    n,
    left: visible.length,
    doneCount: s.done.length,
  }
}

// Marks a key done everywhere. It need not be in any batch (it may have been
// cleared from a filtered view); done never holds a key twice.
export function markDone(state, key) {
  const done = Array.isArray(state?.done) ? state.done : []
  const views = {}
  for (const [name, v] of Object.entries(isObj(state?.views) ? state.views : {})) {
    views[name] = isObj(v) && Array.isArray(v.keys) ? { ...v, keys: v.keys.filter((k) => k !== key) } : v
  }
  return { ...state, done: [...new Set([...done, key])], views }
}

// Browser storage, per day; a failure just means the batch rebuilds.
const STORE = 'today-batch'
export function loadBatchState() {
  try {
    const v = JSON.parse(window.localStorage.getItem(STORE) || 'null')
    return isObj(v) ? v : null
  } catch {
    return null
  }
}
export function saveBatchState(state) {
  try {
    window.localStorage.setItem(STORE, JSON.stringify(state))
  } catch {
    // storage full or blocked: keep going in memory
  }
}
