import { describe, it, expect, vi, beforeEach } from 'vitest'

// Per-table responses ({ data, error }) and every write, so the tests never
// reach the real Supabase client.
const responses = {}
const writes = []
const selects = {}
vi.mock('./supabase', () => ({
  supabase: {
    from: (table) => {
      const q = {}
      for (const m of ['eq', 'order', 'limit', 'range', 'maybeSingle', 'in', 'is']) q[m] = () => q
      q.select = (cols) => {
        selects[table] = cols
        return q
      }
      for (const op of ['insert', 'upsert', 'update']) {
        q[op] = (body, opts) => {
          writes.push({ table, op, body, opts })
          return q
        }
      }
      q.then = (resolve) => resolve(responses[table] || { data: null, error: null })
      return q
    },
  },
}))

// Status update drafts have their own tests (statusUpdates.test.js).
let statusDrafted = 0
vi.mock('./statusUpdatesData', () => ({ draftStatusUpdates: async () => ({ drafted: statusDrafted }) }))
// So do the texts (textOutboxData.test.js).
let queueTexts = async () => ({ queued: 0 })
vi.mock('./textOutboxData', () => ({ queueStatusTexts: () => queueTexts() }))
// And the funded tag (fundedTagData.test.js).
const noTags = { tagged: 0, failed: 0 }
let tagFunded = async () => noTags
vi.mock('./fundedTagData', async (orig) => ({ ...(await orig()), tagFundedBorrowers: () => tagFunded() }))

const { isMissingTable, fetchLoanBundle, fetchLoans, saveImport } = await import('./loansData')
const { DEFAULT_RATES } = await import('./loans')

beforeEach(() => {
  for (const k of Object.keys(responses)) delete responses[k]
  for (const k of Object.keys(selects)) delete selects[k]
  writes.length = 0
})

describe('isMissingTable', () => {
  it('spots a missing relation by code or message', () => {
    expect(isMissingTable({ code: '42P01', message: 'x' })).toBe(true)
    expect(isMissingTable({ code: 'PGRST205', message: 'x' })).toBe(true)
    expect(isMissingTable({ message: 'relation "public.loans" does not exist' })).toBe(true)
    expect(isMissingTable(new Error("Could not find the table 'public.loans' in the schema cache"))).toBe(true)
  })

  it('leaves every other error alone', () => {
    expect(isMissingTable(null)).toBe(false)
    expect(isMissingTable(undefined)).toBe(false)
    expect(isMissingTable({ code: '42501', message: 'permission denied for table loans' })).toBe(false)
    expect(isMissingTable({ code: '42703', message: 'column loans.foo does not exist' })).toBe(false)
    expect(isMissingTable(new Error('Failed to fetch'))).toBe(false)
  })
})

describe('fetchLoanBundle', () => {
  it('reads as "nothing imported yet" before the loans migration', async () => {
    responses.loans = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.loans' in the schema cache" } }
    expect(await fetchLoanBundle()).toEqual({ data: { loans: [], rates: DEFAULT_RATES, lastImport: null }, error: null })
  })

  it('still returns any other error', async () => {
    const error = { code: '42501', message: 'permission denied for table loans' }
    responses.loans = { data: null, error }
    const res = await fetchLoanBundle()
    expect(res.data).toBeNull()
    expect(res.error.message).toBe('permission denied for table loans')
  })

  it('selects explicit columns, never the raw row', async () => {
    responses.loans = { data: [{ id: 'a', amount: 1 }], error: null }
    const res = await fetchLoanBundle()
    expect(res.data.loans).toEqual([{ id: 'a', amount: 1 }])
    expect(selects.loans).not.toBe('*')
    expect(selects.loans.split(',').map((c) => c.trim())).not.toContain('raw')
    expect(selects.loans).toContain('arive_loan_id')
    expect(selects.loans).toContain('funded_on')
  })
})

describe('fetchLoans', () => {
  it('reads only the loans table, explicit columns', async () => {
    responses.loans = { data: [{ id: 'a', amount: 1 }], error: null }
    // The settings and sync_log reads fetchLoanBundle also makes can fail
    // without touching this one.
    responses.settings = { data: null, error: { message: 'settings down' } }
    responses.sync_log = { data: null, error: { message: 'sync_log down' } }
    expect(await fetchLoans()).toEqual({ data: [{ id: 'a', amount: 1 }], error: null })
    expect(selects.loans.split(',').map((c) => c.trim())).not.toContain('raw')
    expect(selects.loans).toContain('contact_id')
    expect(selects.settings).toBeUndefined()
    expect(selects.sync_log).toBeUndefined()
  })

  it('reads as no loans before the loans migration', async () => {
    responses.loans = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.loans' in the schema cache" } }
    expect(await fetchLoans()).toEqual({ data: [], error: null })
  })

  it('returns any other error', async () => {
    responses.loans = { data: null, error: { code: '42501', message: 'permission denied for table loans' } }
    const res = await fetchLoans()
    expect(res.data).toBeNull()
    expect(res.error.message).toBe('permission denied for table loans')
  })
})

describe('saveImport', () => {
  const preview = { loans: [{ arive_loan_id: '1', raw: {} }], counts: { new: 1, updated: 0, unchanged: 0, scenario: 0, unmatched: 0, missing: 0 } }

  it('saves and logs cleanly', async () => {
    expect(await saveImport(preview)).toEqual({ error: null, warning: null, statusDrafts: 0, statusTexts: 0, fundedTags: noTags })
    expect(writes.map((w) => w.table)).toEqual(['loans', 'sync_log'])
  })

  it("sends Arive's closing date as arive_closing_on, never firm_closing_on or close_override", async () => {
    await saveImport({ ...preview, loans: [{ arive_loan_id: '1', firm_closing_on: '2026-12-05', raw: {} }] })
    const row = writes.find((w) => w.table === 'loans').body[0]
    expect(row.arive_closing_on).toBe('2026-12-05')
    expect(row).not.toHaveProperty('firm_closing_on')
    expect(row).not.toHaveProperty('close_override')
  })

  it('warns, not fails, when only the log insert fails', async () => {
    responses.sync_log = { data: null, error: { message: 'new row violates row-level security policy' } }
    expect(await saveImport(preview)).toEqual({
      error: null,
      warning: 'Loans saved, but the import log failed: new row violates row-level security policy',
      statusDrafts: 0,
      statusTexts: 0,
      fundedTags: noTags,
    })
  })

  it('counts the texts lined up, and a failure there never fails the import', async () => {
    queueTexts = async () => ({ queued: 2 })
    expect(await saveImport(preview)).toMatchObject({ error: null, warning: null, statusTexts: 2 })
    queueTexts = async () => { throw new Error('boom') }
    expect(await saveImport(preview)).toMatchObject({ error: null, warning: 'Loans saved, but lining up texts failed: boom', statusTexts: 0, fundedTags: noTags })
    queueTexts = async () => ({ queued: 0 })
  })

  it('returns who was tagged, and a tag failure is a warning, never a failed import', async () => {
    const preview = { loans: [{ arive_loan_id: 'A1', raw: {} }], counts: {} }
    tagFunded = async () => ({ tagged: 1, failed: 0 })
    expect(await saveImport(preview)).toMatchObject({ error: null, warning: null, fundedTags: { tagged: 1 } })
    tagFunded = async () => ({ tagged: 0, failed: 1, error: 'FUB is down.' })
    expect((await saveImport(preview)).warning).toMatch(/tag failed for 1 borrower: FUB is down/)
    tagFunded = async () => { throw new Error('boom') }
    expect(await saveImport(preview)).toMatchObject({ error: null, warning: expect.stringContaining('boom') })
    tagFunded = async () => noTags
  })

  it('writes status, milestones and parties after the loans', async () => {
    responses.loans = { data: [{ id: 'L1', arive_loan_id: '1' }], error: null }
    responses.partner_profiles = { data: [{ id: 'P1', email: 'agent@example.test', phone: null }], error: null }
    const loan = {
      arive_loan_id: '1', stage: 'Submitted to UW', stage_group: 'processing', is_new: false, prev_stage: 'Disclosed',
      buyer_agent_name: 'Alex Agent', buyer_agent_email: 'agent@example.test', raw: { 'Lock Date': '11/05/2026' },
    }
    expect(await saveImport({ ...preview, loans: [loan] })).toEqual({ error: null, warning: null, statusDrafts: 0, statusTexts: 0, fundedTags: noTags })
    expect(writes.map((w) => `${w.table}.${w.op}`)).toEqual([
      'loans.upsert', 'loans.update', 'loan_milestones.upsert', 'loan_milestones.upsert', 'loan_parties.upsert', 'sync_log.insert',
    ])
    expect(writes[1].body).toMatchObject({ status_key: 'submitted_to_uw' })
    expect(writes[1].body.status_entered_at).toBeTruthy()
    expect(writes[2].body[0]).toMatchObject({ loan_id: 'L1', milestone_key: 'locked', approximate: false })
    expect(writes[3].body[0]).toMatchObject({ loan_id: 'L1', milestone_key: 'submitted_to_uw', approximate: true })
    expect(writes[3].opts).toMatchObject({ ignoreDuplicates: true })
    expect(writes[4].body[0]).toMatchObject({ loan_id: 'L1', role: 'buyer_agent', partner_id: 'P1' })
  })

  it('skips scenario loans', async () => {
    responses.loans = { data: [{ id: 'L1', arive_loan_id: '1' }], error: null }
    await saveImport({ ...preview, loans: [{ arive_loan_id: '1', stage: 'Disclosed', is_scenario: true, buyer_agent_name: 'A', raw: {} }] })
    expect(writes.map((w) => w.table)).toEqual(['loans', 'sync_log'])
  })

  it('still saves the loans before migration 0095, with a note', async () => {
    responses.loans = { data: [{ id: 'L1', arive_loan_id: '1' }], error: null }
    responses.loan_milestones = { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } }
    const loan = { arive_loan_id: '1', stage: 'Disclosed', is_new: false, prev_stage: 'Disclosed', raw: { 'Lock Date': '11/05/2026' } }
    const res = await saveImport({ ...preview, loans: [loan] })
    expect(res.error).toBeNull()
    expect(res.warning).toMatch(/0095/)
  })

  it('returns the save error when the loans upsert fails', async () => {
    const error = { message: 'boom' }
    responses.loans = { data: null, error }
    const res = await saveImport(preview)
    expect(res.error).toBe(error)
  })
})
