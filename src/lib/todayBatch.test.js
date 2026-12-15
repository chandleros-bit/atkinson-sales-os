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
  it('treats a malformed or old-shape state as fresh instead of crashing', () => {
    const bad = [
      { day: DAY },
      { day: DAY, n: 3, keys: ['k1'], done: [], seen: [] },
      { day: DAY, done: null, views: {} },
      { day: DAY, done: [], views: { main: { n: 2, keys: 'x', seen: 5 } } },
    ]
    for (const b of bad) {
      const r = resolveBatch(items(3), b, DAY)
      expect(r.n).toBe(1)
      expect(r.batch).toHaveLength(3)
    }
  })
  it('orders by group rank, and an unknown group sorts last', () => {
    const mixed = [{ key: 'h', group: 'handed' }, { key: 'o', group: 'overdue' }, { key: 'x', group: 'mystery' }]
    const first = resolveBatch(mixed, null, DAY)
    const r = resolveBatch([{ key: 'm', group: 'mystery', urgent: true }, ...mixed], first.state, DAY)
    expect(r.batch.map((i) => i.key)).toEqual(['h', 'o', 'm', 'x'])
  })
  it('keeps the same order on later resolves after an arrival, and when due times change', () => {
    const first = resolveBatch(items(12), null, DAY)
    const urgent = { key: 'h1', group: 'handed', urgent: true }
    const vis = [urgent, ...items(12)]
    const a = resolveBatch(vis, first.state, DAY)
    const b = resolveBatch(vis, a.state, DAY)
    expect(b.batch.map((i) => i.key)).toEqual(a.batch.map((i) => i.key))
    const shuffled = [urgent, ...items(12).reverse()]
    expect(resolveBatch(shuffled, a.state, DAY).batch.map((i) => i.key)).toEqual(a.batch.map((i) => i.key))
  })
  it('places an arrival at the top of its own group, not above higher groups', () => {
    const vis = [{ key: 'h0', group: 'handed' }, ...items(3)]
    const first = resolveBatch(vis, null, DAY)
    const r = resolveBatch([{ key: 'r1', group: 'replied', urgent: true }, ...vis], first.state, DAY)
    expect(r.batch.map((i) => i.key)).toEqual(['h0', 'r1', 'k1', 'k2', 'k3'])
  })
  it('an urgent item snoozed at formation counts as an arrival when it returns', () => {
    const urgent = { key: 'h1', group: 'handed', urgent: true }
    const first = resolveBatch(items(3), null, DAY)
    expect(resolveBatch([urgent, ...items(3)], first.state, DAY).batch[0].key).toBe('h1')
  })
  it('prunes an item that left the batch; it does not come back until the next batch', () => {
    const first = resolveBatch(items(3), null, DAY)
    const r = resolveBatch([item(1), item(3)], first.state, DAY)
    expect(r.batch.map((i) => i.key)).toEqual(['k1', 'k3'])
    expect(resolveBatch(items(3), r.state, DAY).batch.map((i) => i.key)).toEqual(['k1', 'k3'])
  })
})

describe('views', () => {
  it('main -> a filtered list -> main gives the same batch and the same n', () => {
    const main = resolveBatch(items(14), null, DAY)
    const list = resolveBatch([item(2), item(3)], main.state, DAY, 'list-a')
    expect(list.batch.map((i) => i.key)).toEqual(['k2', 'k3'])
    const back = resolveBatch(items(14), list.state, DAY)
    expect(back.n).toBe(main.n)
    expect(back.batch.map((i) => i.key)).toEqual(main.batch.map((i) => i.key))
  })
  it('a list view with no overlap does not bump main n', () => {
    const main = resolveBatch(items(3), null, DAY)
    const list = resolveBatch([item(50), item(51)], main.state, DAY, 'list-b')
    expect(list.n).toBe(1)
    expect(resolveBatch(items(3), list.state, DAY).n).toBe(1)
  })
  it('markDone from a list view clears the key from every view and adds it to done', () => {
    const main = resolveBatch(items(3), null, DAY)
    const list = resolveBatch([item(2), item(3)], main.state, DAY, 'list-a')
    const s = markDone(list.state, 'k2')
    expect(s.done).toEqual(['k2'])
    expect(s.views.main.keys).toEqual(['k1', 'k3'])
    expect(s.views['list-a'].keys).toEqual(['k3'])
    expect(resolveBatch([item(1), item(3)], s, DAY).doneCount).toBe(1)
  })
})

describe('markDone', () => {
  it('records a key that is not in any batch, without duplicates', () => {
    const r = resolveBatch(items(3), null, DAY)
    let s = markDone(r.state, 'elsewhere')
    s = markDone(s, 'elsewhere')
    expect(s.done).toEqual(['elsewhere'])
    expect(s.views.main.keys).toEqual(['k1', 'k2', 'k3'])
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
