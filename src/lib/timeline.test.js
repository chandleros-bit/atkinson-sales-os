import { describe, it, expect } from 'vitest'
import { timelineItems, visibleItems, TABS } from './timeline'

const activities = [
  { id: 'e1', type: 'email', occurred_at: '2026-12-09T15:00:00Z', direction: 'inbound', notes: 'Sent the W-2s' },
  { id: 'e2', type: 'email', occurred_at: '2026-12-09T16:00:00Z', direction: 'outbound', notes: 'Got them, thanks' },
  { id: 'c1', type: 'call', occurred_at: '2026-12-08T15:00:00Z', direction: 'outbound', notes: 'Left Message' },
  { id: 'n1', type: 'note', occurred_at: '2026-12-07T15:00:00Z', direction: null, notes: 'Wants to close before Jan' },
]
const stageEvents = [{ id: 9, from_stage: 'Pre-Approved', to_stage: 'Disclosed', at: '2026-12-08T20:00:00Z' }]

describe('timelineItems', () => {
  it('sorts newest first and renders emails as bubbles, calls and notes as rows', () => {
    const items = timelineItems({ activities, stageEvents })
    expect(items.map((i) => `${i.id}:${i.kind}${i.dir ? `:${i.dir}` : ''}`)).toEqual([
      'e2:bubble:out', 'e1:bubble:in', 'stage-9:sync', 'c1:row', 'n1:row',
    ])
    expect(items.find((i) => i.id === 'stage-9').text).toBe('Stage changed to Disclosed')
  })

  it('handles null / missing inputs', () => {
    expect(timelineItems({})).toEqual([])
    expect(timelineItems()).toEqual([])
    expect(timelineItems({ activities: null, stageEvents: null })).toEqual([])
  })

  it('tolerates null notes and unknown types', () => {
    const [a] = timelineItems({ activities: [{ id: 'x', type: 'voicemail', occurred_at: '2026-12-01T10:00:00Z', notes: null }] })
    expect(a.text).toBe('')
    expect(a.label).toBe('voicemail')
    expect(a.kind).toBe('row')
  })

  it('says "Stage cleared" when there is no to_stage', () => {
    const [s] = timelineItems({ stageEvents: [{ id: 1, to_stage: null, at: '2026-12-01T10:00:00Z' }] })
    expect(s.text).toBe('Stage cleared')
  })

  it('orders ties deterministically: same time, higher id first, regardless of input order', () => {
    const at = '2026-12-09T15:00:00Z'
    const a = [{ id: 'a', type: 'note', occurred_at: at }, { id: 'b', type: 'note', occurred_at: at }]
    const fwd = timelineItems({ activities: a }).map((i) => i.id)
    const rev = timelineItems({ activities: [...a].reverse() }).map((i) => i.id)
    expect(fwd).toEqual(['b', 'a'])
    expect(rev).toEqual(fwd)
  })

  it('compares numeric ids numerically (10 before 9)', () => {
    const at = '2026-12-09T15:00:00Z'
    const ids = timelineItems({ activities: [{ id: 9, type: 'note', occurred_at: at }, { id: 10, type: 'note', occurred_at: at }] }).map((i) => i.id)
    expect(ids).toEqual([10, 9])
  })

  it('sorts by instant, not string (offset timestamps) and sinks missing/bad dates last', () => {
    const items = timelineItems({
      activities: [
        { id: 'bad', type: 'note', occurred_at: 'nope' },
        { id: 'none', type: 'note', occurred_at: null },
        { id: 'early', type: 'note', occurred_at: '2026-12-09T10:00:00-05:00' }, // 15:00Z
        { id: 'late', type: 'note', occurred_at: '2026-12-09T14:00:00Z' },
      ],
    })
    expect(items.map((i) => i.id)).toEqual(['early', 'late', 'none', 'bad'])
  })

  it('gives each item a local day key; date-only timestamps keep their calendar date', () => {
    const items = timelineItems({
      activities: [
        { id: 'd', type: 'note', occurred_at: '2026-12-09T00:00:00Z' }, // date-only
        { id: 'z', type: 'note', occurred_at: null },
      ],
    })
    expect(items.find((i) => i.id === 'd').day).toBe('2026-12-09')
    expect(items.find((i) => i.id === 'z').day).toBe(null)
  })
})

describe('visibleItems', () => {
  const items = timelineItems({ activities, stageEvents })
  it('hides sync events by default and counts them', () => {
    const v = visibleItems(items, 'conversation', false)
    expect(v.syncCount).toBe(1)
    expect(v.items.some((i) => i.kind === 'sync')).toBe(false)
  })
  it('shows them when asked', () => {
    expect(visibleItems(items, 'conversation', true).items.some((i) => i.kind === 'sync')).toBe(true)
  })
  it('the Notes tab is notes only', () => {
    expect(visibleItems(items, 'notes', true).items.map((i) => i.id)).toEqual(['n1'])
  })
  it('includes bot notes on the Notes tab', () => {
    const it2 = timelineItems({ activities: [{ id: 'b', type: 'bot_note', occurred_at: '2026-12-01T10:00:00Z' }] })
    expect(visibleItems(it2, 'notes', false).items.map((i) => i.id)).toEqual(['b'])
  })
  it('Tasks and Files tabs show no timeline items', () => {
    expect(visibleItems(items, 'tasks', true).items).toEqual([])
    expect(visibleItems(items, 'files', true).items).toEqual([])
  })
  it('handles null items', () => {
    expect(visibleItems(null, 'conversation', false)).toEqual({ items: [], syncCount: 0 })
  })
})

it('has the four tabs, Conversation first', () => {
  expect(TABS.map((t) => t.label)).toEqual(['Conversation', 'Notes', 'Tasks', 'Files'])
})
