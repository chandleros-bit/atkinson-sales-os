// @vitest-environment jsdom
// useReplies: owner only (the assistant gets [] and no reads), reloads on the
// app's change events without overlapping loads, and stops after unmount.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, createElement } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const auth = { role: 'owner' }
const db = { rows: [], blocked: [], hold: false, reads: 0, order: null, fail: false }
const held = []
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('./supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (table) => ({
      select: () => ({
        order: (col, opts) => ({
          limit: async () => {
            db.reads += 1
            db.order = [col, opts]
            if (db.fail) throw new Error('network down')
            const snap = { data: [...db.rows], error: null }
            return db.hold ? new Promise((r) => held.push(() => r(snap))) : snap
          },
        }),
        eq: () => ({ maybeSingle: async () => ({ data: table === 'settings' ? { value: { addresses: db.blocked } } : null, error: null }) }),
      }),
    }),
  },
}))

const { useReplies, resetRepliesStore } = await import('./useReplies')

let seen
function Probe() {
  seen = useReplies()
  return null
}
const fire = (name) => act(async () => window.dispatchEvent(new Event(name)))
const row = (id, from) => ({ id, contact_id: `c-${id}`, business_id: 'bay', occurred_at: '2026-12-10T15:00:00Z', subject: 's', from_email: from, body: 'hi', name: id, email: from })

let root
let host
beforeEach(() => {
  auth.role = 'owner'
  db.rows = [row('a', 'a@gmail.com'), row('b', 'desk@titleco.com')]
  db.blocked = ['@titleco.com']
  db.hold = false
  db.reads = 0
  db.order = null
  resetRepliesStore()
  db.fail = false
  held.length = 0
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
})

const mount = () => act(async () => root.render(createElement(Probe)))

describe('useReplies', () => {
  it('loads the owner\'s replies without his blocked senders', async () => {
    await mount()
    expect(seen.map((r) => r.id)).toEqual(['a'])
  })

  it('reads newest first, so a long list keeps the newest', async () => {
    await mount()
    expect(db.order).toEqual(['occurred_at', { ascending: false }])
  })

  it('a thrown read keeps the rows shown and is not an unhandled rejection', async () => {
    await mount()
    db.fail = true
    await fire('focus')
    expect(seen.map((r) => r.id)).toEqual(['a'])
  })

  it('the assistant gets nothing and reads nothing', async () => {
    auth.role = 'assistant'
    await mount()
    await fire('crm-action:done')
    await fire('focus')
    expect(seen).toEqual([])
    expect(db.reads).toBe(0)
  })

  it('reloads on crm-action:done, today:changed and focus', async () => {
    await mount()
    const before = db.reads
    await fire('crm-action:done')
    await fire('today:changed')
    await fire('focus')
    expect(db.reads).toBe(before + 3)
  })

  it('never runs two loads at once: events during a load make one more load after it', async () => {
    db.hold = true
    await mount()
    expect(db.reads).toBe(1)
    await fire('crm-action:done')
    await fire('focus')
    expect(db.reads).toBe(1)
    db.hold = false
    await act(async () => held.shift()())
    expect(db.reads).toBe(2)
  })

  it('stops after unmount', async () => {
    db.hold = true
    await mount()
    act(() => root.unmount())
    root = createRoot(host)
    db.hold = false
    await act(async () => held.shift()())
    await fire('crm-action:done')
    expect(db.reads).toBe(1)
  })

  it('two subscribers share one poller: one read, one reload per event', async () => {
    function Two() {
      seen = useReplies()
      useReplies()
      return null
    }
    await act(async () => root.render(createElement('div', null, createElement(Two), createElement(Two))))
    expect(db.reads).toBe(1)
    await fire('today:changed')
    expect(db.reads).toBe(2)
  })

})
