// The outbox and STOP list reads and writes: off before migration 0106, and
// never a text when the STOP list can't be read.
import { describe, it, expect, vi, beforeEach } from 'vitest'

let replies, calls
const query = (table) => {
  const c = { table, op: 'select', args: [] }
  const q = {}
  for (const m of ['select', 'eq', 'in', 'lt', 'gte', 'order', 'limit', 'range', 'maybeSingle']) q[m] = (...a) => { c.args.push([m, ...a]); return q }
  for (const m of ['insert', 'update', 'upsert', 'delete']) q[m] = (body) => { c.op = m; c.body = body; return q }
  q.then = (ok, no) => {
    calls.push(c)
    const r = replies[`${table}.${c.op}`] ?? replies[table] ?? { data: [], error: null, count: 0 }
    return Promise.resolve(r).then(ok, no)
  }
  return q
}
vi.mock('./supabase', () => ({ isDemoMode: false, supabase: { from: (t) => query(t) } }))
let crm
vi.mock('./writeback', () => ({ invokeCrmAction: vi.fn(async () => crm) }))
const { loadTexts, queueStatusTexts, markSent, noteText } = await import('./textOutboxData')
const { loadStops, setStop, resetStops } = await import('./textStops')
const { invokeCrmAction } = await import('./writeback')
const { loadPointRows } = await import('./pointRows')
const { fetchAll } = await import('./fetchAll')

const NOW = new Date('2026-12-21T16:00:00Z')
const missing = (t) => ({ data: null, error: { code: 'PGRST205', message: `Could not find the table 'public.${t}' in the schema cache` } })
const did = (table, op) => calls.filter((c) => c.table === table && c.op === op)

beforeEach(() => {
  replies = {}
  calls = []
  crm = { status: 'ok', results: [{ step: 'add_note', ok: true }] }
  resetStops()
  invokeCrmAction.mockClear()
  globalThis.window = { dispatchEvent: vi.fn() }
})
const milestone = () => {
  replies.loan_milestones = { data: [{ id: 'm', loan_id: 'l1', milestone_key: 'funded' }], error: null }
  replies.loans = { data: [{ id: 'l1', business_id: 'bay', contact_id: 'c1', borrower_first: 'Sam' }], error: null }
  replies.contacts = { data: [{ id: 'c1', name: 'Sam Sample', phone: '7135550142' }], error: null }
  replies.settings = { data: null, error: null }
}

describe('queueStatusTexts', () => {
  it('lines up a text for a new milestone', async () => {
    milestone()
    expect(await queueStatusTexts(NOW)).toMatchObject({ queued: 1 })
    expect(did('text_outbox', 'upsert')[0].body[0]).toMatchObject({ to_phone_e164: '+17135550142', ref_key: 'status_update:l1:funded' })
  })
  it('lines up nothing for a number on the STOP list', async () => {
    milestone()
    replies.text_stops = { data: [{ phone_digits: '7135550142', contact_id: null }], error: null }
    expect(await queueStatusTexts(NOW)).toMatchObject({ queued: 0, skipped: { stopped: 1 } })
    expect(did('text_outbox', 'upsert')).toEqual([])
  })
  it("writes nothing when the STOP list can't be read", async () => {
    milestone()
    replies.text_stops = { data: null, error: { code: '500', message: 'boom' } }
    await expect(queueStatusTexts(NOW)).rejects.toThrow('boom')
    expect(did('text_outbox', 'upsert')).toEqual([])
  })
  it('is off before the migration and when its switch is false', async () => {
    milestone()
    replies.text_stops = missing('text_stops')
    expect(await queueStatusTexts(NOW)).toEqual({ queued: 0, off: true })
    replies.settings = { data: { value: false }, error: null }
    expect(await queueStatusTexts(NOW)).toEqual({ queued: 0, off: true })
  })
})

describe('loadTexts', () => {
  const row = { id: 't1', contact_id: 'c1', to_phone_e164: '+17135550142' }
  it('shows none before the migration', async () => {
    replies.text_outbox = missing('text_outbox')
    expect(await loadTexts(NOW)).toEqual({ waiting: [], expired: 0 })
  })
  it('expires old ones first and leaves out anyone on the STOP list', async () => {
    replies['text_outbox.select'] = { data: [row, { ...row, id: 't2', contact_id: 'c2', to_phone_e164: '+17135550199' }], error: null }
    replies.text_stops = { data: [{ phone_digits: '7135550199', contact_id: null }], error: null }
    const r = await loadTexts(NOW)
    expect(r.waiting.map((t) => t.id)).toEqual(['t1'])
    expect(calls[0]).toMatchObject({ table: 'text_outbox', op: 'update', body: { status: 'expired' } })
  })
  it("fails when the STOP list can't be read", async () => {
    replies['text_outbox.select'] = { data: [row], error: null }
    replies.text_stops = { data: null, error: { code: '500', message: 'boom' } }
    await expect(loadTexts(NOW)).rejects.toThrow('boom')
  })
})

describe('sending', () => {
  it('marks only a text still waiting', async () => {
    expect(await markSent('t1', 'Hi')).toBe(false)
    expect(did('text_outbox', 'update')[0].args).toContainEqual(['eq', 'status', 'waiting'])
    replies['text_outbox.update'] = { data: [{ id: 't1' }], error: null }
    expect(await markSent('t1', 'Hi')).toBe(true)
  })
  it('says when the note did not save', async () => {
    expect(await noteText('c1', 'Hi')).toBeNull()
    crm = { status: 'refused', error: 'Write-back is off' }
    expect(await noteText('c1', 'Hi')).toBeTruthy()
  })
})

describe('setStop', () => {
  it('saves the number, drops waiting texts and notes it', async () => {
    expect(await setStop(true, { phone: '(713) 555-0142', contactId: 'c1' })).toEqual({ warning: null })
    expect(did('text_stops', 'upsert')[0].body).toEqual({ phone_digits: '7135550142', contact_id: 'c1' })
    expect(did('text_outbox', 'update')).toHaveLength(2)
    expect(invokeCrmAction).toHaveBeenCalledTimes(1)
  })
  it('refuses part of a number and reports a failed save', async () => {
    await expect(setStop(true, { phone: '555-0142' })).rejects.toThrow('10-digit')
    replies.text_stops = missing('text_stops')
    await expect(setStop(true, { phone: '7135550142' })).rejects.toThrow('0106')
  })
  it('keeps the STOP when only the note fails', async () => {
    crm = { status: 'error', error: 'down' }
    expect((await setStop(true, { phone: '7135550142', contactId: 'c1' })).warning).toContain("note didn't save")
  })
  it('lifting it leaves the outbox alone', async () => {
    await setStop(false, { phone: '7135550142', contactId: 'c1' })
    expect(did('text_stops', 'delete')).toHaveLength(2)
    expect(did('text_outbox', 'update')).toEqual([])
  })
})

describe('loadStops', () => {
  it('is not ready before the migration', async () => {
    replies.text_stops = missing('text_stops')
    expect(await loadStops()).toMatchObject({ ready: false, rows: [] })
  })
})

describe('points', () => {
  const db = { from: (t) => query(t) }
  it('counts a text marked sent, and none before the migration', async () => {
    replies.text_outbox = { data: [{ id: 't1', business_id: 'bay', sent_at: '2026-12-21T16:00:00Z' }], error: null }
    expect((await loadPointRows(db, fetchAll, '2026-01-01')).activities).toEqual([{ id: 't1', business_id: 'bay', type: 'text', direction: 'outbound', occurred_at: '2026-12-21T16:00:00Z' }])
    replies.text_outbox = missing('text_outbox')
    expect((await loadPointRows(db, fetchAll, '2026-01-01')).activities).toEqual([])
    replies.text_outbox = { data: null, error: { message: 'boom' } }
    await expect(loadPointRows(db, fetchAll, '2026-01-01')).rejects.toThrow('boom')
  })
})
