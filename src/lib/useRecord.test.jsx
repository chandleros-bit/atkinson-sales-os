// @vitest-environment jsdom
// useRecord: the record page's one load. Pins the touch merge and its
// unknown state, per-query failures that don't blank the page, the stale
// response guard, event reloads, and the two fact writers.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({ demo: false, tables: {}, log: [], touch: null, invoke: null }))

vi.mock('./supabase', () => {
  const builder = (table) => {
    const call = { table, eq: [], order: [], gte: [], in: [], ops: [] }
    h.log.push(call)
    const run = () => {
      const t = h.tables[table]
      const r = typeof t === 'function' ? t(call) : t
      return Promise.resolve(r ?? { data: null, error: null })
    }
    const q = {
      select: (c) => ((call.select = c), q),
      eq: (c, v) => (call.eq.push([c, v]), q),
      gte: (c, v) => (call.gte.push([c, v]), q),
      in: (c, v) => (call.in.push([c, v]), q),
      order: (c, o) => (call.order.push([c, o]), q),
      limit: () => q,
      upsert: (row, opt) => (call.ops.push(['upsert', row], ['onConflict', opt?.onConflict]), q),
      delete: () => (call.ops.push(['delete']), q),
      maybeSingle: () => run(),
      then: (res, rej) => run().then(res, rej),
    }
    return q
  }
  return {
    supabase: { from: builder },
    get isDemoMode() {
      return h.demo
    },
  }
})
vi.mock('./touches', () => ({ fetchContactTouch: (id) => (typeof h.touch === 'function' ? h.touch(id) : Promise.resolve(h.touch)) }))
vi.mock('./writeback', () => ({ invokeCrmAction: (...a) => h.invoke(...a) }))

const { useRecord } = await import('./useRecord')

let latest
function Probe({ id }) {
  latest = useRecord(id)
  return null
}
let root
async function mount(id) {
  if (root) await act(async () => root.unmount())
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe id={id} />))
  await flush()
}
async function rerender(id) {
  await act(async () => root.render(<Probe id={id} />))
}
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const ok = (data) => ({ data, error: null })
const bad = (message) => ({ data: null, error: { message } })

const PERSON = { id: 'c1', business_id: 'bay', name: 'Maria Lopez', on_board: true, stage: 'Hot' }

function base() {
  h.demo = false
  h.log.length = 0
  h.invoke = vi.fn()
  h.touch = ok({ id: 'c1', last_outbound_at: '2026-12-01T10:00:00Z', last_inbound_at: null, crm_last_activity_at: '2026-12-02T10:00:00Z' })
  h.tables = {
    v_people: ok(PERSON),
    v_active_pipeline: ok({ id: 'c1', stage: 'Hot', lead_source: 'Zillow', crm_created_at: '2026-11-01T00:00:00Z', docs_tracked: true }),
    v_lead_signals: ok({ lead_source: 'Zillow', crm_created_at: '2026-11-01T00:00:00Z' }),
    loans: ok([]),
    lead_quick_facts: ok([{ field: 'program', value: 'FHA' }]),
    contacts: ok({ raw: { Lead_Source: 'x' } }),
    contact_summaries: ok({ summary: 'Warm.', generated_at: '2026-12-01T00:00:00Z' }),
    bot_drafts: ok([]),
    contact_stage_events: ok([]),
    v_tasks: ok([{ id: 't1', title: 'Call', due_at: '2026-12-15T00:00:00Z' }]),
    activities: ok([]),
  }
}
const callsTo = (t) => h.log.filter((c) => c.table === t)

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  root = null
})

beforeEach(() => {
  base()
  latest = null
  document.body.innerHTML = ''
})

describe('useRecord load', () => {
  it('returns everything for a ready person', async () => {
    await mount('c1')
    expect(latest.status).toBe('ready')
    expect(latest.person.name).toBe('Maria Lopez')
    expect(latest.quick).toEqual({ program: 'FHA' })
    expect(latest.summary.summary).toBe('Warm.')
    expect(latest.tasks).toHaveLength(1)
    expect(latest.failed).toEqual([])
    expect(latest.touchKnown).toBe(true)
    expect(latest.draftsKnown).toBe(true)
  })

  it('merges touch times over the lead signal row and keeps source and created', async () => {
    h.tables.v_lead_signals = ok({ lead_source: 'Zillow', crm_created_at: '2026-11-01T00:00:00Z', last_outbound_at: 'STALE' })
    await mount('c1')
    expect(latest.signal.last_outbound_at).toBe('2026-12-01T10:00:00Z')
    expect(latest.signal.crm_last_activity_at).toBe('2026-12-02T10:00:00Z')
    expect(latest.signal.lead_source).toBe('Zillow')
    expect(latest.signal.crm_created_at).toBe('2026-11-01T00:00:00Z')
  })

  it('a failed touch read makes touches unknown and never leaks lead-signal touch times', async () => {
    h.touch = bad('boom')
    h.tables.v_lead_signals = ok({ lead_source: 'Zillow', last_outbound_at: 'STALE' })
    await mount('c1')
    expect(latest.status).toBe('ready')
    expect(latest.touchKnown).toBe(false)
    expect(latest.signal.last_outbound_at ?? null).toBeNull()
    expect(latest.failed).toContain('touches')
  })

  it('a rejected touch read is also unknown', async () => {
    h.touch = () => Promise.reject(new Error('net'))
    await mount('c1')
    expect(latest.touchKnown).toBe(false)
    expect(latest.status).toBe('ready')
  })

  it('reads stage events newest first, ties by id desc', async () => {
    await mount('c1')
    expect(callsTo('contact_stage_events')[0].order).toEqual([['at', { ascending: false }], ['id', { ascending: false }]])
  })

  it('filters bot drafts by contact', async () => {
    await mount('c1')
    const c = callsTo('bot_drafts')[0]
    expect(c.eq).toContainEqual(['contact_id', 'c1'])
    expect(c.gte[0][0]).toBe('created_at')
  })

  it('a draft read error is not "no bot": draftsKnown false, page still renders', async () => {
    h.tables.bot_drafts = bad('nope')
    await mount('c1')
    expect(latest.status).toBe('ready')
    expect(latest.draftsKnown).toBe(false)
    expect(latest.drafts).toEqual([])
    expect(latest.failed).toContain('drafts')
  })

  it('one failed side query does not blank the page and is recorded', async () => {
    h.tables.activities = bad('x')
    h.tables.v_tasks = () => Promise.reject(new Error('net'))
    await mount('c1')
    expect(latest.status).toBe('ready')
    expect(latest.person.name).toBe('Maria Lopez')
    expect(latest.activity).toEqual([])
    expect(latest.failed.sort()).toEqual(['activity', 'tasks'])
  })

  it('owner-only tables that come back empty for the assistant are not errors', async () => {
    h.tables.contact_summaries = ok(null)
    h.tables.lead_quick_facts = ok([])
    h.tables.contact_stage_events = ok([])
    h.tables.bot_drafts = ok([])
    await mount('c1')
    expect(latest.status).toBe('ready')
    expect(latest.summary).toBeNull()
    expect(latest.quick).toEqual({})
    expect(latest.stageEvents).toEqual([])
    expect(latest.failed).toEqual([])
    expect(latest.draftsKnown).toBe(true)
  })

  it('missing person -> missing; person error -> error', async () => {
    h.tables.v_people = ok(null)
    await mount('c1')
    expect(latest.status).toBe('missing')
    base()
    h.tables.v_people = bad('down')
    await mount('c1')
    expect(latest.status).toBe('error')
    expect(latest.error).toBeTruthy()
  })

  it('MPG reads the zoho raw and the mpg board; Bay reads loans and quick facts', async () => {
    h.tables.v_people = ok({ ...PERSON, business_id: 'mpg' })
    await mount('c1')
    expect(callsTo('v_mpg_contacts')).toHaveLength(1)
    expect(callsTo('loans')).toHaveLength(0)
    expect(latest.raw).toEqual({ Lead_Source: 'x' })
    base()
    await mount('c1')
    expect(callsTo('loans')).toHaveLength(1)
    expect(callsTo('v_active_pipeline')).toHaveLength(1)
    // Bayway reads only the lead form's first note from contacts, never raw.
    expect(callsTo('contacts').map((c) => c.select)).toEqual(['first_note'])
  })

  it('Bayway reads the lead form first note from contacts, not the capped activity list', async () => {
    h.tables.contacts = (call) => ok(call.select === 'first_note' ? { first_note: 'Credit: 660-699 / loan type: DSCR Purchase' } : { raw: {} })
    await mount('c1')
    expect(latest.firstNote).toBe('Credit: 660-699 / loan type: DSCR Purchase')
    expect(callsTo('contacts')[0].eq).toEqual([['id', 'c1']])
  })

  it('MPG has no lead form note; a failed first-note read is its own failed part', async () => {
    h.tables.v_people = ok({ ...PERSON, business_id: 'mpg' })
    await mount('c1')
    expect(latest.firstNote).toBe(null)
    expect(callsTo('contacts').map((c) => c.select)).toEqual(['raw'])
    base()
    h.tables.contacts = bad('down')
    await mount('c1')
    expect(latest.status).toBe('ready')
    expect(latest.firstNote).toBe(null)
    expect(latest.failed).toEqual(['firstNote'])
  })

  it('reads loans newest-updated first before the limit', async () => {
    await mount('c1')
    expect(callsTo('loans')[0].order).toEqual([['updated_at', { ascending: false }]])
  })

  it('every selected board column exists on its view', async () => {
    await mount('c1')
    const cols = callsTo('v_active_pipeline')[0].select
    for (const c of ['stage_since', 'crm_created_at', 'last_outbound_call_at', 'open_task_count', 'oldest_open_due_at', 'lead_source', 'docs_tracked', 'docs_outstanding', 'docs_oldest_requested_at', 'doc_notes']) expect(cols).toContain(c)
  })
})

describe('useRecord stale responses', () => {
  it('ignores a slow answer for the previous id', async () => {
    let release
    const slow = new Promise((r) => (release = r))
    h.tables.v_people = (call) => {
      const id = call.eq.find(([c]) => c === 'id')[1]
      return id === 'a' ? slow : Promise.resolve(ok({ ...PERSON, id: 'b', name: 'Bea' }))
    }
    await mount('a')
    await rerender('b')
    await flush()
    expect(latest.person.name).toBe('Bea')
    await act(async () => release(ok({ ...PERSON, id: 'a', name: 'Slow Al' })))
    await flush()
    expect(latest.person.name).toBe('Bea')
  })

  it('drops a slow side-table answer for the previous id', async () => {
    let release
    const slow = new Promise((r) => (release = r))
    h.tables.v_tasks = (call) => (call.eq.find(([c]) => c === 'contact_id')[1] === 'a' ? slow : Promise.resolve(ok([{ id: 'tb', title: 'B task', due_at: null }])))
    h.tables.v_people = (call) => {
      const id = call.eq.find(([c]) => c === 'id')[1]
      return Promise.resolve(ok({ ...PERSON, id, name: id }))
    }
    await mount('a')
    await rerender('b')
    await flush()
    expect(latest.person.id).toBe('b')
    expect(latest.tasks[0].id).toBe('tb')
    await act(async () => release(ok([{ id: 'ta', title: 'A task', due_at: null }])))
    await flush()
    expect(latest.person.id).toBe('b')
    expect(latest.tasks[0].id).toBe('tb')
  })

  it('resets to loading when the id changes', async () => {
    await mount('c1')
    h.tables.v_people = () => new Promise(() => {})
    await rerender('c2')
    expect(latest.status).toBe('loading')
    expect(latest.person).toBeNull()
  })
})

describe('useRecord events', () => {
  it('summary:refreshed reloads only for this contact', async () => {
    await mount('c1')
    const n = callsTo('v_people').length
    await act(async () => window.dispatchEvent(new CustomEvent('summary:refreshed', { detail: { contactId: 'other' } })))
    await flush()
    expect(callsTo('v_people')).toHaveLength(n)
    await act(async () => window.dispatchEvent(new CustomEvent('summary:refreshed', { detail: { contactId: 'c1' } })))
    await flush()
    expect(callsTo('v_people').length).toBe(n + 1)
  })

  it('crm-action:done reloads, keeping what is on screen meanwhile', async () => {
    await mount('c1')
    const n = callsTo('v_people').length
    await act(async () => window.dispatchEvent(new CustomEvent('crm-action:done', { detail: {} })))
    await flush()
    expect(callsTo('v_people').length).toBe(n + 1)
    expect(latest.status).toBe('ready')
  })

  const done = (detail) => act(async () => { window.dispatchEvent(new CustomEvent('crm-action:done', { detail })); await new Promise((r) => setTimeout(r, 0)) })

  it('crm-action:done reloads only for this contact (or when no contact is named)', async () => {
    await mount('c1')
    const n = () => callsTo('v_people').length
    const n0 = n()
    await done({ contact_id: 'other', contact_ids: null })
    await done({ contact_id: null, contact_ids: ['x', 'y'] })
    expect(n()).toBe(n0)
    await done({ contact_id: 'c1', contact_ids: null })
    expect(n()).toBe(n0 + 1)
    await done({ contact_id: null, contact_ids: ['x', 'c1'] })
    expect(n()).toBe(n0 + 2)
    await done({ contact_id: null, contact_ids: null })
    expect(n()).toBe(n0 + 3)
    await done(undefined)
    expect(n()).toBe(n0 + 4)
  })

  it('after an id change the done event reloads the new id', async () => {
    await mount('c1')
    await rerender('c2')
    await flush()
    const n = callsTo('v_people').length
    await done({ contact_id: 'c1' })
    expect(callsTo('v_people')).toHaveLength(n)
    await done({ contact_id: 'c2' })
    expect(callsTo('v_people')).toHaveLength(n + 1)
    expect(callsTo('v_people').at(-1).eq).toContainEqual(['id', 'c2'])
  })

  it('after unmount neither event loads', async () => {
    await mount('c1')
    await act(async () => root.unmount())
    root = null
    const n = h.log.length
    await done({ contact_id: 'c1' })
    await act(async () => window.dispatchEvent(new CustomEvent('summary:refreshed', { detail: { contactId: 'c1' } })))
    await flush()
    expect(h.log).toHaveLength(n)
  })

  it('a failed reload keeps the page and records the error', async () => {
    await mount('c1')
    h.tables.v_people = bad('down')
    await act(async () => window.dispatchEvent(new CustomEvent('crm-action:done', { detail: {} })))
    await flush()
    expect(latest.status).toBe('ready')
    expect(latest.person.name).toBe('Maria Lopez')
    expect(latest.error).toBeTruthy()
  })
})

describe('useRecord demo mode', () => {
  it('shows the demo person with no queries', async () => {
    h.demo = true
    const { demoPeople } = await import('./demoData')
    const p = demoPeople()[0]
    await mount(p.id)
    expect(latest.status).toBe('ready')
    expect(latest.person.id).toBe(p.id)
    expect(h.log).toHaveLength(0)
    await rerender('nobody')
    await flush()
    expect(latest.status).toBe('missing')
  })
})

describe('useRecord writers', () => {
  it('saveQuick upserts on contact_id,field, deletes on blank by both keys, errors as a string', async () => {
    await mount('c1')
    h.tables.lead_quick_facts = ok(null)
    expect(await latest.saveQuick('timeline', ' Now ')).toBeNull()
    const up = callsTo('lead_quick_facts').at(-1)
    expect(up.ops[0][1]).toMatchObject({ contact_id: 'c1', field: 'timeline', value: 'Now' })
    expect(up.ops[1]).toEqual(['onConflict', 'contact_id,field'])
    await act(async () => {})
    expect(latest.quick.timeline).toBe('Now')
    expect(await latest.saveQuick('timeline', '')).toBeNull()
    const del = callsTo('lead_quick_facts').at(-1)
    expect(del.ops[0][0]).toBe('delete')
    expect(del.eq).toEqual([['contact_id', 'c1'], ['field', 'timeline']])
    h.tables.lead_quick_facts = bad('denied')
    expect(typeof (await latest.saveQuick('timeline', 'x'))).toBe('string')
  })

  const mpg = async () => {
    h.tables.v_people = ok({ ...PERSON, business_id: 'mpg' })
    await mount('c1')
    h.invoke.mockResolvedValue({ status: 'ok', results: [{ ok: true, step: 'set_fields' }] })
  }

  it('saveZoho sends exact contact_id and fields, and does not reload by itself', async () => {
    await mpg()
    const n = callsTo('v_people').length
    expect(await latest.saveZoho('Monthly_Volume_1', '$12,000')).toBeNull()
    const req = h.invoke.mock.calls[0][0]
    expect(req.action).toBe('set_fields')
    expect(req.contact_id).toBe('c1')
    expect(req.payload.fields).toEqual({ Monthly_Volume_1: 12000 })
    await flush()
    expect(callsTo('v_people')).toHaveLength(n)
  })

  it('saveZoho: blank clears to null, Dual_Pricing is a boolean, blank Pricing is refused', async () => {
    await mpg()
    await latest.saveZoho('Software', '  ')
    expect(h.invoke.mock.calls[0][0].payload.fields).toEqual({ Software: null })
    await latest.saveZoho('Dual_Pricing', 'Dual pricing')
    expect(h.invoke.mock.calls[1][0].payload.fields).toEqual({ Dual_Pricing: true })
    await latest.saveZoho('Dual_Pricing', 'Standard')
    expect(h.invoke.mock.calls[2][0].payload.fields).toEqual({ Dual_Pricing: false })
    expect(await latest.saveZoho('Dual_Pricing', '')).toMatch(/^Not saved: Pricing/)
    expect(h.invoke).toHaveBeenCalledTimes(3)
  })

  it('saveZoho shows server refusals as-is and catches thrown errors', async () => {
    await mpg()
    h.invoke.mockResolvedValue({ status: 'refused', error: 'Not allowed for you' })
    expect(await latest.saveZoho('Software', 'Clover')).toBe('Not allowed for you')
    h.invoke.mockRejectedValue(new Error('network down'))
    expect(await latest.saveZoho('Software', 'Clover')).toBe('Not saved: network down')
  })

  it('saveZoho rejects invalid input and read-only fields without calling crm-action', async () => {
    await mpg()
    expect(await latest.saveZoho('Monthly_Volume_1', 'lots')).toMatch(/^Not saved: Monthly volume/)
    expect(await latest.saveZoho('Lead_Source', 'x')).toMatch(/^Not saved/)
    expect(await latest.saveZoho('Nope', 'x')).toMatch(/^Not saved/)
    expect(h.invoke).not.toHaveBeenCalled()
  })

  it('readOnly (the assistant) refuses both writers without touching the database', async () => {
    h.tables.v_people = ok({ ...PERSON, business_id: 'mpg' })
    root = createRoot(document.createElement('div'))
    function RO() {
      latest = useRecord('c1', { readOnly: true })
      return null
    }
    await act(async () => root.render(<RO />))
    await flush()
    const n = h.log.length
    const msg = "Not saved: the assistant login can't edit facts"
    expect(await latest.saveQuick('timeline', 'Now')).toBe(msg)
    expect(await latest.saveQuick('timeline', '')).toBe(msg)
    expect(await latest.saveZoho('Software', 'x')).toBe(msg)
    expect(h.log).toHaveLength(n)
    expect(h.invoke).not.toHaveBeenCalled()
  })
})
