import { describe, it, expect, vi, beforeEach } from 'vitest'

const writes = []
const reads = []
const mock = { demo: false, failWrite: false, failRead: false, throwWrite: false, rows: [] }
vi.mock('./supabase', () => ({
  get isDemoMode() {
    return mock.demo
  },
  get supabase() {
    if (mock.demo) return null
    return {
      from: (table) => ({
        upsert: async (row, opts) => {
          if (mock.throwWrite) throw new Error('network down')
          writes.push({ table, row, opts })
          return { error: mock.failWrite ? new Error('write failed') : null }
        },
        select: (cols) => ({
          order: (col) => ({
            range: async (from, to) => {
              reads.push({ table, cols, col, from, to })
              return mock.failRead ? { data: null, error: new Error('read failed') } : { data: mock.rows, error: null }
            },
          }),
        }),
      }),
    }
  },
}))

const { phoneDigits, flagBadNumber, loadBadNumbers, isBadNumber, badNumberIds, dialSkips, shouldFlagBadNumber } = await import('./badNumbers')

beforeEach(() => {
  writes.length = 0
  reads.length = 0
  mock.demo = false
  mock.failWrite = false
  mock.failRead = false
  mock.throwWrite = false
  mock.rows = []
})

describe('phoneDigits', () => {
  it('keeps the last 10 digits', () => {
    expect(phoneDigits('(913) 713-5946')).toBe('9137135946')
    expect(phoneDigits('+1 913-713-5946')).toBe('9137135946')
    expect(phoneDigits('19137135946')).toBe('9137135946')
  })
  it('is null only when there are no digits', () => {
    expect(phoneDigits('')).toBeNull()
    expect(phoneDigits(null)).toBeNull()
    expect(phoneDigits(undefined)).toBeNull()
    expect(phoneDigits('n/a')).toBeNull()
  })
  it('keeps a short number as its digits', () => {
    expect(phoneDigits('713-5946')).toBe('7135946')
  })
})

describe('isBadNumber', () => {
  it('no flag is never bad', () => {
    expect(isBadNumber(null, '9137135946')).toBe(false)
    expect(isBadNumber(undefined, '9137135946')).toBe(false)
  })
  it('a flag with no number covers whatever number the contact has', () => {
    expect(isBadNumber({ contact_id: 'c1', phone_digits: null }, '9137135946')).toBe(true)
    expect(isBadNumber({ contact_id: 'c1', phone_digits: null }, null)).toBe(true)
  })
  it('a flag on the same number is bad, however it is written', () => {
    expect(isBadNumber({ contact_id: 'c1', phone_digits: '9137135946' }, '+1 (913) 713-5946')).toBe(true)
  })
  it('a flag on a short number lifts once the phone is a full number', () => {
    const flag = { contact_id: 'c1', phone_digits: phoneDigits('713-5946') }
    expect(isBadNumber(flag, '713 5946')).toBe(true)
    expect(isBadNumber(flag, '(913) 713-5946')).toBe(false)
  })
  it('a contact whose number has changed is no longer bad', () => {
    expect(isBadNumber({ contact_id: 'c1', phone_digits: '9137135946' }, '8165550000')).toBe(false)
    expect(isBadNumber({ contact_id: 'c1', phone_digits: '9137135946' }, null)).toBe(false)
  })
})

describe('badNumberIds', () => {
  it('is the set of contact ids still flagged against their current phone', () => {
    const flags = [
      { contact_id: 'a', phone_digits: '9137135946' },
      { contact_id: 'b', phone_digits: '9137135946' },
      { contact_id: 'c', phone_digits: null },
    ]
    const phones = { a: '(913) 713-5946', b: '816-555-0000', c: '' }
    expect(badNumberIds(flags, (id) => phones[id])).toEqual(new Set(['a', 'c']))
  })
  it('handles no flags', () => {
    expect(badNumberIds(null, () => null)).toEqual(new Set())
    expect(badNumberIds([], () => null)).toEqual(new Set())
  })
})

describe('dialSkips', () => {
  const rows = [
    { id: 'a', phone: '9137135946' },
    { id: 'b', phone: '8165550000' },
    { id: 'c', phone: '8165551111' },
  ]
  it('merges Not today with numbers still flagged against each row', () => {
    const flags = [
      { contact_id: 'b', phone_digits: '9137135946' }, // number changed since
      { contact_id: 'c', phone_digits: '8165551111' },
    ]
    const { badNumbers, skips } = dialSkips(new Set(['a']), flags, rows)
    expect(badNumbers).toEqual(new Set(['c']))
    expect(skips).toEqual(new Set(['a', 'c']))
  })
  it('a flagged contact stays skipped when its Not today is undone', () => {
    const flags = [{ contact_id: 'c', phone_digits: null }]
    expect(dialSkips(new Set(), flags, rows).skips).toEqual(new Set(['c']))
  })
  it('a flag for a contact not on the list still counts when it has no number', () => {
    expect(dialSkips(new Set(), [{ contact_id: 'z', phone_digits: null }], rows).badNumbers).toEqual(new Set(['z']))
    expect(dialSkips(new Set(), [{ contact_id: 'z', phone_digits: '9137135946' }], rows).badNumbers).toEqual(new Set())
  })
  it('handles nothing loaded', () => {
    expect(dialSkips(undefined, undefined, undefined)).toEqual({ badNumbers: new Set(), skips: new Set() })
  })
})

describe('shouldFlagBadNumber', () => {
  it('only a clean Bad number by the owner', () => {
    expect(shouldFlagBadNumber({ outcome: 'bad_number', role: 'owner', summary: { tone: 'ok' } })).toBe(true)
    expect(shouldFlagBadNumber({ outcome: 'bad_number', role: undefined, summary: { tone: 'ok' } })).toBe(true)
    expect(shouldFlagBadNumber({ outcome: 'no_answer', role: 'owner', summary: { tone: 'ok' } })).toBe(false)
    expect(shouldFlagBadNumber({ outcome: 'bad_number', role: 'owner', summary: { tone: 'partial' } })).toBe(false)
    expect(shouldFlagBadNumber({ outcome: 'bad_number', role: 'owner', summary: { tone: 'error' } })).toBe(false)
    expect(shouldFlagBadNumber({ outcome: 'bad_number', role: 'owner', summary: null })).toBe(false)
    expect(shouldFlagBadNumber({ outcome: 'bad_number', role: 'assistant', summary: { tone: 'ok' } })).toBe(false)
  })
})

describe('flagBadNumber', () => {
  it('upserts the contact with the number it was bad on', async () => {
    const res = await flagBadNumber('c1', '(913) 713-5946')
    expect(res).toEqual({ error: null })
    expect(writes).toHaveLength(1)
    expect(writes[0]).toMatchObject({ table: 'bad_numbers', row: { contact_id: 'c1', phone_digits: '9137135946' }, opts: { onConflict: 'user_id,contact_id' } })
    expect(Number.isNaN(Date.parse(writes[0].row.flagged_at))).toBe(false)
  })
  it('an unknown number flags with null digits', async () => {
    await flagBadNumber('c1', undefined)
    expect(writes[0].row.phone_digits).toBeNull()
  })
  it('returns the error when the write fails', async () => {
    mock.failWrite = true
    const res = await flagBadNumber('c1', '9137135946')
    expect(res.error).toBeInstanceOf(Error)
  })
  it('returns a thrown error instead of throwing', async () => {
    mock.throwWrite = true
    const res = await flagBadNumber('c1', '9137135946')
    expect(res.error.message).toBe('network down')
  })
  it('writes nothing in demo mode', async () => {
    mock.demo = true
    expect(await flagBadNumber('c1', '9137135946')).toEqual({ error: null })
    expect(writes).toEqual([])
  })
})

describe('loadBadNumbers', () => {
  it('reads contact_id and phone_digits, paged and ordered', async () => {
    mock.rows = [{ contact_id: 'c1', phone_digits: '9137135946' }]
    expect(await loadBadNumbers()).toEqual({ data: mock.rows, error: null })
    expect(reads[0]).toMatchObject({ table: 'bad_numbers', cols: 'contact_id, phone_digits', col: 'contact_id', from: 0 })
  })
  it('returns the error when the read fails', async () => {
    mock.failRead = true
    const res = await loadBadNumbers()
    expect(res.data).toBeNull()
    expect(res.error.message).toBe('read failed')
  })
  it('is empty in demo mode', async () => {
    mock.demo = true
    expect(await loadBadNumbers()).toEqual({ data: [], error: null })
    expect(reads).toEqual([])
  })
})
