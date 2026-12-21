import { describe, it, expect } from 'vitest'
import { buildClientUpdates, composeUpdate, centralDate, BOT } from './client-update.ts'

const WEEK = '2026-12-18'
const loan = (o = {}) => ({
  id: 'L1', contact_id: 'C1', stage: 'Submitted to UW', stage_group: 'processing',
  borrower_first: 'Pat', borrower_name: 'Pat Example', borrower_email: 'pat@example.test',
  property_address: '1 Sample Way, Houston, TX 77001', scenario_auto: false, scenario_override: null, ...o,
})
const docs = [{ contact_id: 'C1', doc_type: 'Pay stubs' }, { contact_id: 'C1', doc_type: 'Bank statements' }]
const base = { loans: [loan()], contacts: [{ id: 'C1', name: 'Pat Example', email: 'other@example.test' }], docs, existing: [], week: WEEK }

describe('composeUpdate', () => {
  it('names the street, the stage in plain words and each document', () => {
    const { subject, body } = composeUpdate({ first: 'Pat', stage: 'Submitted to UW', street: '1 Sample Way', docs: ['Bank statements', 'Pay stubs'] })
    expect(subject).toBe('Your loan update: 1 Sample Way')
    expect(body).toContain('Hi Pat,')
    expect(body).toContain('Right now, your file is with the underwriter.')
    expect(body).toContain('- Bank statements\n- Pay stubs')
  })
  it('reads well with one item, no street and an unknown stage', () => {
    const { subject, body } = composeUpdate({ first: null, stage: 'Mystery', street: null, docs: ['ID'] })
    expect(subject).toBe('Your weekly loan update')
    expect(body).toContain('Hi there,')
    expect(body).toContain("Here's your Friday update.\n")
    expect(body).toContain('one item from you:\n- ID')
  })
})

describe('buildClientUpdates', () => {
  it('drafts one email per borrower who owes documents', () => {
    const { rows, skipped } = buildClientUpdates(base)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      bot: BOT, draft_type: 'email', status: 'waiting', contact_id: 'C1', to_email: 'pat@example.test',
      meta: { week: WEEK, loan_id: 'L1', docs: ['Bank statements', 'Pay stubs'] },
    })
    expect(rows[0].body).toBe(rows[0].original_body)
    expect(skipped).toEqual({ nothing_owed: 0, already_drafted: 0 })
  })

  it('skips borrowers who owe nothing, closed or scenario loans', () => {
    const r = buildClientUpdates({
      ...base,
      loans: [loan(), loan({ id: 'L2', contact_id: 'C2' }), loan({ id: 'L3', contact_id: 'C3', stage_group: 'funded' }),
        loan({ id: 'L4', contact_id: 'C4', scenario_override: true })],
      docs: [...docs, { contact_id: 'C3', doc_type: 'X' }, { contact_id: 'C4', doc_type: 'X' }],
    })
    expect(r.rows.map((x) => x.contact_id)).toEqual(['C1'])
    expect(r.skipped.nothing_owed).toBe(1)
  })

  it('uses the loan furthest along when a borrower has two', () => {
    const r = buildClientUpdates({ ...base, loans: [loan({ id: 'A', stage: 'Pre-Approved', stage_group: 'prospect' }), loan({ id: 'B', stage: 'Clear To Close', stage_group: 'closing' })] })
    expect(r.rows).toHaveLength(1)
    expect(r.rows[0].meta).toMatchObject({ loan_id: 'B' })
  })

  it("doesn't draft twice in a week or on top of one still waiting", () => {
    expect(buildClientUpdates({ ...base, existing: [{ contact_id: 'C1', status: 'skipped', meta: { week: WEEK } }] }).rows).toEqual([])
    expect(buildClientUpdates({ ...base, existing: [{ contact_id: 'C1', status: 'waiting', meta: { week: '2026-12-11' } }] }).rows).toEqual([])
    expect(buildClientUpdates({ ...base, existing: [{ contact_id: 'C1', status: 'sent', meta: { week: '2026-12-11' } }] }).rows).toHaveLength(1)
  })

  it("falls back to the contact's email and name", () => {
    const r = buildClientUpdates({ ...base, loans: [loan({ borrower_email: null, borrower_first: null })] })
    expect(r.rows[0]).toMatchObject({ to_email: 'other@example.test' })
    expect(String(r.rows[0].body)).toContain('Hi Pat,')
  })
})

describe('centralDate', () => {
  it('uses the Central calendar day', () => {
    expect(centralDate(new Date('2026-12-19T03:00:00Z'))).toBe('2026-12-18')
    expect(centralDate(new Date('2026-12-18T13:00:00Z'))).toBe('2026-12-18')
  })
})
