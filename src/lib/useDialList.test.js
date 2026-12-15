// @vitest-environment jsdom
// useDialList: skips = Not today (dial_skips) + numbers still flagged bad
// (bad_numbers). A flag merges at once and survives overlapping reloads; a
// failed bad_numbers read keeps the old flags without holding the list back.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, createElement } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const db = { rows: [], skips: [], flags: [], failFlags: false, hold: false }
const held = []
const flagReads = { n: 0 }
vi.mock('./supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (table) => ({
      select: () => ({
        order: () => ({
          range: async () => {
            if (table === 'bad_numbers') {
              flagReads.n += 1
              return db.failFlags ? { data: null, error: new Error('read failed') } : { data: [...db.flags], error: null }
            }
            const snap = { data: [...db.rows], error: null }
            return db.hold ? new Promise((r) => held.push(() => r(snap))) : snap
          },
        }),
        gte: async () => ({ data: db.skips.map((id) => ({ contact_id: id })), error: null }),
      }),
      upsert: async () => ({ error: null }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}))

const { useDialList } = await import('./useDialList')
const { BAD_NUMBER_EVENT } = await import('./badNumbers')

let seen
function Probe() {
  seen = useDialList()
  return null
}

const flag = (contactId, phoneDigits) => act(async () => window.dispatchEvent(new CustomEvent(BAD_NUMBER_EVENT, { detail: { contactId, phoneDigits } })))
const fire = (name) => act(async () => window.dispatchEvent(new Event(name)))
const ids = (set) => [...set].sort()

let root
beforeEach(async () => {
  db.rows = [
    { id: 'a', phone: '9137135946' },
    { id: 'b', phone: '8165550000' },
  ]
  db.skips = []
  db.flags = []
  db.failFlags = false
  db.hold = false
  held.length = 0
  flagReads.n = 0
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(createElement(Probe)))
})
afterEach(async () => {
  await act(async () => root.unmount())
})

describe('useDialList', () => {
  it('skips Not today and numbers still flagged against the row', async () => {
    db.skips = ['b']
    db.flags = [{ contact_id: 'a', phone_digits: '9137135946' }]
    await fire('focus')
    expect(ids(seen.skips)).toEqual(['a', 'b'])
    expect(ids(seen.badNumbers)).toEqual(['a'])
  })

  it('a flag event merges the flag at once, then reloads', async () => {
    db.hold = true
    db.flags = [{ contact_id: 'a', phone_digits: '9137135946' }]
    await flag('a', '9137135946')
    expect(ids(seen.badNumbers)).toEqual(['a'])
    expect(seen.skips.has('a')).toBe(true)
    expect(held).toHaveLength(1)
    await act(async () => held[0]())
    expect(ids(seen.badNumbers)).toEqual(['a'])
  })

  it('an older load resolving last does not drop a just-saved flag', async () => {
    db.hold = true
    await fire('crm-action:done') // load A reads before the flag saved
    db.flags = [{ contact_id: 'a', phone_digits: '9137135946' }]
    await flag('a', '9137135946') // load B
    expect(held).toHaveLength(2)
    await act(async () => held[1]())
    await act(async () => held[0]())
    expect(ids(seen.badNumbers)).toEqual(['a'])
    expect(seen.skips.has('a')).toBe(true)
  })

  it('a failed bad_numbers read sets only badNumbersError and keeps the old flags', async () => {
    db.flags = [{ contact_id: 'a', phone_digits: null }]
    await fire('focus')
    expect(ids(seen.badNumbers)).toEqual(['a'])
    db.failFlags = true
    db.rows = [...db.rows, { id: 'c', phone: '8165551111' }]
    await fire('focus')
    expect(seen.badNumbersError).toBe('read failed')
    expect(seen.error).toBeNull()
    expect(seen.rows).toHaveLength(3)
    expect(ids(seen.badNumbers)).toEqual(['a'])
  })

  it('unskip undoes a Not today but leaves a flagged number skipped', async () => {
    db.skips = ['a', 'b']
    db.flags = [{ contact_id: 'a', phone_digits: null }]
    await fire('focus')
    await act(async () => seen.unskip('a'))
    await act(async () => seen.unskip('b'))
    expect(ids(seen.skips)).toEqual(['a'])
    await act(async () => seen.skipToday('b'))
    expect(ids(seen.skips)).toEqual(['a', 'b'])
  })

  it('stops listening once unmounted', async () => {
    await act(async () => root.unmount())
    const before = flagReads.n
    await flag('a', '9137135946')
    await fire('crm-action:done')
    await fire('focus')
    expect(flagReads.n).toBe(before)
    root = createRoot(document.createElement('div')) // for afterEach
  })
})
