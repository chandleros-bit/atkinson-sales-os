// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { BATCH_SIZE, resolveBatch, markDone, loadBatchState, saveBatchState } from './todayBatch'

const DAY = '2026-12-10'
const item = (n, o = {}) => ({ key: `k${n}`, group: 'today', ...o })
const items = (count, from = 1) => Array.from({ length: count }, (_, i) => item(from + i))

describe('resolveBatch', () => {
  it('starts batch 1 with the first 10', () => {
    const r = resolveBatch(items(14), null, DAY)
    expect(BATCH_SIZE).toBe(10)
    expect(r.n).toBe(1)
    expect(r.batch.map((i) => i.key)).toEqual(items(10).map((i) => i.key))
    expect(r.left).toBe(14)
  })
  it('keeps the batch fixed while it has items, whatever arrives', () => {
    const first = resolveBatch(items(14), null, DAY)
    const later = resolveBatch([item(99), ...items(14)], first.state, DAY)
    expect(later.batch.map((i) => i.key)).toEqual(first.batch.map((i) => i.key))
  })
  it('urgent arrivals join the current batch at the top of their group, past 10 if need be', () => {
    const first = resolveBatch(items(12), null, DAY)
    const urgent = { key: 'h1', group: 'handed', urgent: true }
    const r = resolveBatch([urgent, ...items(12)], first.state, DAY)
    expect(r.batch[0].key).toBe('h1')
    expect(r.batch).toHaveLength(11)
  })
  it('an urgent item already waiting when the batch formed does not jump in', () => {
    const waiting = Array.from({ length: 12 }, (_, i) => ({ key: `h${i}`, group: 'handed', urgent: true }))
    const first = resolveBatch(waiting, null, DAY)
    expect(resolveBatch(waiting, first.state, DAY).batch).toHaveLength(10)
  })
  it('loads the next 10 when the batch is cleared', () => {
    let r = resolveBatch(items(14), null, DAY)
    let state = r.state
    for (const i of r.batch) state = markDone(state, i.key)
    const remaining = items(4, 11)
    r = resolveBatch(remaining, state, DAY)
    expect(r.n).toBe(2)
    expect(r.batch.map((i) => i.key)).toEqual(['k11', 'k12', 'k13', 'k14'])
    expect(r.doneCount).toBe(10)
  })
  it('starts over on a new day; nothing rolls over by itself', () => {
    const r1 = resolveBatch(items(3), null, DAY)
    const r2 = resolveBatch(items(3), markDone(r1.state, 'k1'), '2026-12-11')
    expect(r2.n).toBe(1)
    expect(r2.doneCount).toBe(0)
  })
  it('treats a state missing done/seen/keys as fresh instead of crashing', () => {
    for (const bad of [{ day: DAY }, { day: DAY, n: 3 }, { day: DAY, keys: 'x', done: null, seen: 5 }]) {
      const r = resolveBatch(items(3), bad, DAY)
      expect(r.n).toBe(1)
      expect(r.batch).toHaveLength(3)
      expect(r.doneCount).toBe(0)
    }
  })
  it('orders by the shared group ranking', () => {
    const mixed = [item(1), { key: 'o', group: 'overdue' }, { key: 'h', group: 'handed' }]
    expect(resolveBatch(mixed, null, DAY).batch.map((i) => i.key)).toEqual(['h', 'o', 'k1'])
  })
})

describe('markDone', () => {
  it('records a key that is not in the batch, without duplicates', () => {
    const r = resolveBatch(items(3), null, DAY)
    let s = markDone(r.state, 'elsewhere')
    s = markDone(s, 'elsewhere')
    expect(s.done).toEqual(['elsewhere'])
    expect(s.keys).toEqual(['k1', 'k2', 'k3'])
  })
  it('works on a state with missing fields', () => {
    expect(markDone({ day: DAY }, 'a').done).toEqual(['a'])
  })
})

describe('batch state storage', () => {
  beforeEach(() => window.localStorage.clear())
  it('round-trips a saved state', () => {
    const s = resolveBatch(items(2), null, DAY).state
    saveBatchState(s)
    expect(loadBatchState()).toEqual(s)
  })
  it('returns null for nothing, malformed JSON, or a non-object', () => {
    expect(loadBatchState()).toBeNull()
    for (const raw of ['{nope', '42', '"str"', 'null', '[1,2]']) {
      window.localStorage.setItem('today-batch', raw)
      expect(loadBatchState()).toBeNull()
    }
  })
})
