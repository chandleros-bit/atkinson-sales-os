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
    expect(items.find((i) => i.id === 'stage-9').text).toBe('Moved from Pre-Approved to Disclosed')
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

  it('day is the local calendar date of the instant (evening call stays that day)', () => {
    const evening = new Date(2026, 11, 9, 18).toISOString()
    const midnightZ = '2026-12-09T00:00:00Z'
    const items = timelineItems({
      activities: [
        { id: 'c', type: 'call', occurred_at: evening },
        { id: 'z', type: 'note', occurred_at: null },
      ],
      stageEvents: [{ id: 1, to_stage: 'X', at: evening }],
    })
    expect(items.find((i) => i.id === 'c').day).toBe('2026-12-09')
    expect(items.find((i) => i.id === 'stage-1').day).toBe('2026-12-09')
    expect(items.find((i) => i.id === 'z').day).toBe(null)
    // a real instant is never re-read as a CRM date-only value
    const d = new Date(midnightZ)
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    expect(timelineItems({ activities: [{ id: 'm', type: 'call', occurred_at: midnightZ }] })[0].day).toBe(local)
  })

  it('only inbound/outbound set a side; null or unknown direction is neutral', () => {
    const at = '2026-12-09T15:00:00Z'
    const dirs = timelineItems({
      activities: [
        { id: 'a', type: 'text', occurred_at: at, direction: null },
        { id: 'b', type: 'email', occurred_at: at, direction: 'weird' },
        { id: 'c', type: 'text', occurred_at: at, direction: 'outbound' },
        { id: 'd', type: 'text', occurred_at: at, direction: 'inbound' },
      ],
    })
    const by = Object.fromEntries(dirs.map((i) => [i.id, i]))
    expect(by.a.dir).toBe(null)
    expect(by.b.dir).toBe(null)
    expect(by.a.kind).toBe('bubble')
    expect(by.c.dir).toBe('out')
    expect(by.d.dir).toBe('in')
  })

  it('words stage events by what is known', () => {
    const t = (e) => timelineItems({ stageEvents: [{ id: 1, at: '2026-12-09T15:00:00Z', ...e }] })[0].text
    expect(t({ from_stage: 'Pre-Approved', to_stage: 'Disclosed' })).toBe('Moved from Pre-Approved to Disclosed')
    expect(t({ from_stage: null, to_stage: 'New Lead' })).toBe('Stage set to New Lead')
    expect(t({ from_stage: 'New Lead', to_stage: null })).toBe('Stage cleared')
  })

  it('keeps the first of two identical stage events within 60 seconds and drops the repeat within 60 seconds', () => {
    const ev = (id, at, f = 'A', t = 'B') => ({ id, from_stage: f, to_stage: t, at })
    const ids = (evs) => timelineItems({ stageEvents: evs }).filter((i) => i.kind === 'sync').map((i) => i.id)
    expect(ids([ev(1, '2026-12-09T15:00:00Z'), ev(2, '2026-12-09T15:00:30Z')])).toEqual(['stage-1'])
    expect(ids([ev(1, '2026-12-09T15:00:00Z'), ev(2, '2026-12-09T15:05:00Z')])).toEqual(['stage-2', 'stage-1'])
    expect(ids([ev(1, '2026-12-09T15:00:00Z'), ev(2, '2026-12-09T15:00:30Z', 'A', 'C')])).toEqual(['stage-2', 'stage-1'])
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
  it('keeps bot notes out of the Notes tab but in Conversation', () => {
    const it2 = timelineItems({ activities: [{ id: 'b1', type: 'bot_note', occurred_at: '2026-12-10T12:00:00Z', notes: '[CA bot draft]...' }] })
    expect(visibleItems(it2, 'notes', true).items).toEqual([])
    expect(visibleItems(it2, 'conversation', false).items.map((i) => i.label)).toEqual(['Bot note'])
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

it('an email bubble shows its subject above and the body inside', () => {
  const [item] = timelineItems({ activities: [{ id: 'e9', type: 'email', occurred_at: '2026-12-10T15:00:00Z', direction: 'inbound', notes: 'W-2s', excerpt: 'Here they are.' }] })
  expect(item).toMatchObject({ kind: 'bubble', dir: 'in', subject: 'W-2s', text: 'Here they are.' })
})

it('a FUB email reads its bodyExcerpt; with no body the text is the subject; texts and notes carry no subject', () => {
  const [fub] = timelineItems({ activities: [{ id: 'e8', type: 'email', occurred_at: '2026-12-10T15:00:00Z', direction: 'inbound', notes: 'W-2s', excerpt: 'Attached.', body: null }] })
  expect(fub).toMatchObject({ subject: 'W-2s', text: 'Attached.' })
  const [bare] = timelineItems({ activities: [{ id: 'e7', type: 'email', occurred_at: '2026-12-10T15:00:00Z', direction: 'inbound', notes: 'W-2s' }] })
  expect(bare).toMatchObject({ subject: '', text: 'W-2s' })
  const [txt] = timelineItems({ activities: [{ id: 't1', type: 'text', occurred_at: '2026-12-10T15:00:00Z', direction: 'inbound', notes: 'hi', body: 'ignored?' }] })
  expect(txt.subject).toBeNull()
  const [note] = timelineItems({ activities: [{ id: 'n1', type: 'note', occurred_at: '2026-12-10T15:00:00Z', notes: 'called', body: 'x' }] })
  expect(note).toMatchObject({ subject: null, text: 'called' })
})

it('email text is plain, capped, and never a full body field; a subject equal to the text is not repeated', () => {
  const at = '2026-12-10T15:00:00Z'
  const one = (a) => timelineItems({ activities: [{ id: 'x', type: 'email', occurred_at: at, direction: 'inbound', ...a }] })[0]
  expect(one({ notes: 'S', excerpt: '<p>Hi&nbsp;there</p>\n\n<b>Bold</b>   text' }).text).toBe('Hi there Bold text')
  expect(one({ notes: 'S', excerpt: 'Bob <bob@x.com> wrote: 1 &lt; 2 &amp; 3 &gt; 0 &quot;ok&quot; it&#39;s&nbsp;here' }).text).toBe('Bob <bob@x.com> wrote: 1 < 2 & 3 > 0 "ok" it\'s here')
  expect(one({ notes: 'S', excerpt: '&amp;lt;' }).text).toBe('&lt;')
  expect(one({ notes: 'S', excerpt: 'x'.repeat(2000) }).text).toHaveLength(600)
  expect(one({ notes: 'S', content: 'From Zoho' }).text).toBe('From Zoho')
  expect(one({ notes: 'S', excerpt: 'FUB', content: 'Zoho' }).text).toBe('FUB')
  expect(one({ notes: 'S', body: '<html>full</html>' }).text).toBe('S')
  expect(one({ notes: 'Same words', excerpt: 'Same words' }).subject).toBe('')
  expect(one({ notes: 'W-2s', excerpt: 'Here they are.' }).subject).toBe('W-2s')
})
