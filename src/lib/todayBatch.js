// Batches of 10 (spec 2026-12-10 Today, section 3). Pure. state:
//   { day, n, keys, done, seen }
// keys: the current batch; done: cleared today; seen: every key present when
// the batch formed (an urgent item already waiting then is not an arrival).
// visible: visibleQueue() output (already ordered, done and snoozed removed).
import { GROUP_RANK } from './todayQueue'

export const BATCH_SIZE = 10

const fresh = (day) => ({ day, n: 0, keys: [], done: [], seen: [] })
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// A stored state is only trusted when it is for today and has its three lists;
// anything else (old shape, hand-edited, half-written) starts the day over.
function usable(state, day) {
  if (!isObj(state) || state.day !== day) return null
  if (!Array.isArray(state.keys) || !Array.isArray(state.done) || !Array.isArray(state.seen)) return null
  return state
}

export function resolveBatch(visible, state, day) {
  const s = usable(state, day) || fresh(day)
  const live = new Set(visible.map((i) => i.key))
  let keys = s.keys.filter((k) => live.has(k))
  let seen = s.seen
  let n = Number.isFinite(s.n) ? s.n : 0
  let arrivals = []
  if (keys.length) {
    const inBatch = new Set(keys)
    const seenSet = new Set(seen)
    arrivals = visible.filter((i) => i.urgent && !inBatch.has(i.key) && !seenSet.has(i.key)).map((i) => i.key)
    keys = [...keys, ...arrivals]
    seen = [...seen, ...arrivals]
  } else if (visible.length) {
    keys = visible.slice(0, BATCH_SIZE).map((i) => i.key)
    seen = visible.map((i) => i.key)
    n += 1
  }
  const inBatch = new Set(keys)
  const fresher = new Set(arrivals)
  const place = new Map(visible.map((i, idx) => [i.key, idx]))
  const batch = visible
    .filter((i) => inBatch.has(i.key))
    .sort(
      (a, b) =>
        GROUP_RANK[a.group] - GROUP_RANK[b.group] ||
        (fresher.has(b.key) ? 1 : 0) - (fresher.has(a.key) ? 1 : 0) ||
        place.get(a.key) - place.get(b.key),
    )
  return { state: { day, n, keys, done: s.done, seen }, batch, n, left: visible.length, doneCount: s.done.length }
}

// Marks a key done. It need not be in the batch (it may have been cleared from
// a filtered view); done never holds a key twice.
export function markDone(state, key) {
  const keys = Array.isArray(state?.keys) ? state.keys : []
  const done = Array.isArray(state?.done) ? state.done : []
  return { ...state, keys: keys.filter((k) => k !== key), done: [...new Set([...done, key])] }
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
