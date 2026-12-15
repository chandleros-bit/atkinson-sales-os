// @vitest-environment jsdom
// useTodayBatch: late and consecutive finishes compose, a finish before the
// first load isn't lost to yesterday's state, a failed reload keeps the last
// batch, and pending snoozes stay hidden while in flight.
import { describe, it, expect, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { useTodayBatch } from './useTodayBatch'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const DAY = '2026-12-10'
const NOW = new Date(`${DAY}T10:00:00`).getTime()
const item = (key, o = {}) => ({ key, kind: 'call', list: 'calls', group: 'today', book: 'bay', contactId: key.split(':')[1], dueAt: NOW, at: null, ...o })
const ITEMS = [item('contact:a'), item('contact:b'), { ...item('estimate:f'), kind: 'file', list: 'files', contactId: 'f' }]

let api
let root
function Probe(props) {
  api = useTodayBatch(props)
  return null
}
const base = { ready: true, items: ITEMS, snoozes: [], view: 'main', day: DAY, now: NOW }
async function render(props = {}) {
  if (!root) root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe {...base} {...props} />))
}
const stored = () => JSON.parse(window.localStorage.getItem('today-batch') || 'null')
const keys = () => api.batch.map((i) => i.key)

beforeEach(async () => {
  if (root) await act(async () => root.unmount())
  root = null
  window.localStorage.clear()
})

describe('useTodayBatch', () => {
  it('a late finish keeps both the done mark and a batch formed since', async () => {
    await render()
    const early = api
    await render({ view: 'files' })
    expect(stored().views.files.keys).toEqual(['estimate:f'])
    await act(async () => early.finishKeys(['contact:a']))
    expect(stored().done).toEqual(['contact:a'])
    expect(stored().views.files.keys).toEqual(['estimate:f'])
    expect(stored().views.main.keys).toEqual(['contact:b', 'estimate:f'])
  })

  it('consecutive finishes from the same render compose', async () => {
    await render()
    const early = api
    await act(async () => {
      early.finishKeys(['contact:a'])
      early.finishKeys(['contact:b'])
    })
    expect(stored().done).toEqual(['contact:a', 'contact:b'])
    expect(keys()).toEqual(['estimate:f'])
    expect(api.doneCount).toBe(2)
  })

  it('a finish before the first load, on a new day, is not lost', async () => {
    window.localStorage.setItem('today-batch', JSON.stringify({ day: '2026-12-09', done: ['contact:z'], views: { main: { n: 3, keys: ['contact:z'], seen: [] } } }))
    await render({ ready: false })
    expect(api.ready).toBe(false)
    expect(stored().day).toBe('2026-12-09')
    await act(async () => api.finishKeys(['contact:a']))
    expect(stored()).toMatchObject({ day: DAY, done: ['contact:a'] })
    await render({ ready: true })
    expect(keys()).toEqual(['contact:b', 'estimate:f'])
    expect(stored().done).toEqual(['contact:a'])
  })

  it('keeps the last batch when a later reload fails, without saving', async () => {
    await render()
    const before = window.localStorage.getItem('today-batch')
    await render({ ready: false, items: [] })
    expect(api.stale).toBe(true)
    expect(keys()).toEqual(['contact:a', 'contact:b', 'estimate:f'])
    expect(window.localStorage.getItem('today-batch')).toBe(before)
  })

  it('clearContact clears every call row for that person', async () => {
    await render({ items: [...ITEMS, item('quiet:a', { group: 'overdue', onlyIn: 'quiet' })] })
    await act(async () => api.clearContact('a', 'Ann moved to nurture after 5 tries.'))
    expect(stored().done).toEqual(['contact:a', 'quiet:a'])
    expect(api.lines).toEqual(['Ann moved to nurture after 5 tries.'])
  })

  it('a snooze in flight stays pending through a reload; a failed one comes back', async () => {
    await render()
    let first
    await act(async () => {
      first = api.startSnooze('contact:a')
    })
    expect(first).toBe(true)
    expect(api.startSnooze('contact:a')).toBe(false)
    expect(keys()).toEqual(['contact:b', 'estimate:f'])
    // A reload that already has the snooze, while the call is still out.
    await render({ snoozes: [{ item_key: 'contact:a', until: new Date(NOW + 86_400_000).toISOString(), count: 1 }] })
    expect(api.pending.has('contact:a')).toBe(true)
    await act(async () => api.endSnooze('contact:b', false))
    await act(async () => api.startSnooze('contact:b'))
    expect(keys()).toEqual(['estimate:f'])
    await act(async () => api.endSnooze('contact:b', false))
    expect(keys()).toEqual(['contact:b', 'estimate:f'])
  })

  it('one local finish per row at a time', async () => {
    await render()
    expect(api.startLocal('estimate:f')).toBe(true)
    expect(api.startLocal('estimate:f')).toBe(false)
    api.endLocal('estimate:f')
    expect(api.startLocal('estimate:f')).toBe(true)
  })

  it('a stale view shows its own batch', async () => {
    await render()
    await render({ view: 'files' })
    await render({ view: 'main', ready: false })
    expect(api.stale).toBe(true)
    expect(keys()).toEqual(['contact:a', 'contact:b', 'estimate:f'])
  })

  it('done marks only grow, through finishes and new batches', async () => {
    await render()
    await act(async () => api.finishKeys(['contact:a']))
    await render({ items: [...ITEMS, item('contact:c', { urgent: true, group: 'replied' })] })
    await act(async () => api.finishKeys(['contact:b']))
    await render({ view: 'files' })
    expect(stored().done).toEqual(['contact:a', 'contact:b'])
    expect(api.doneCount).toBe(2)
  })

  it('clearContact with no call rows returns 0 and adds no line', async () => {
    await render()
    let n
    await act(async () => {
      n = api.clearContact('nobody', 'A line')
    })
    expect(n).toBe(0)
    expect(api.lines).toEqual([])
  })
})
