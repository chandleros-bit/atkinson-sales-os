import { describe, it, expect } from 'vitest'
import { closingColumns, withoutClosingContacts } from './closingColumns'

const NOW = new Date('2026-12-10T09:00:00').getTime()
const loan = (o) => ({ id: o.id, business_id: 'bay', borrower_name: o.id, amount: 300000, stage: 'Loan Setup', stage_group: 'processing', contact_id: null, funded_on: null, firm_closing_on: null, scenario_auto: false, scenario_override: null, ...o })

describe('closingColumns', () => {
  it('puts Arive loans in Processing, Clear to Close and Funded this month', () => {
    const cols = closingColumns(
      [
        loan({ id: 'p1', stage_group: 'processing', stage: 'Submitted to UW', firm_closing_on: '2026-12-20' }),
        loan({ id: 'p2', stage_group: 'processing', firm_closing_on: '2026-12-15' }),
        loan({ id: 'c1', stage_group: 'closing', stage: 'Clear To Close' }),
        loan({ id: 'f1', stage_group: 'funded', funded_on: '2026-12-03' }),
        loan({ id: 'f0', stage_group: 'funded', funded_on: '2026-11-28' }),
        loan({ id: 'pr', stage_group: 'prospect', stage: 'App Intake' }),
        loan({ id: 'sc', stage_group: 'processing', scenario_auto: true }),
        loan({ id: 'ad', stage_group: 'adverse', stage: 'Adverse' }),
        loan({ id: 'ot', stage_group: 'other', stage: 'Underwriting Hold' }),
      ],
      NOW,
    )
    expect(cols.map((c) => c.stage)).toEqual(['Processing', 'Clear to Close', 'Funded this month'])
    expect(cols.map((c) => c.cards.map((k) => k.loan_id))).toEqual([['p2', 'p1'], ['c1'], ['f1']])
    expect(cols.every((c) => c.isClosing)).toBe(true)
  })
  it('makes card rows with the loan facts', () => {
    const [proc] = closingColumns([loan({ id: 'p1', contact_id: 'c-9', borrower_phone: '7135550142', lender: 'UWM' })], NOW)
    expect(proc.cards[0]).toMatchObject({ id: 'loan:p1', loan_id: 'p1', contact_id: 'c-9', name: 'p1', stage: 'Processing', arive_stage: 'Loan Setup', amount: 300000, lender: 'UWM', phone: '7135550142', isLoan: true })
  })
})

describe('assisted loans and ties', () => {
  it('leaves a colleague\'s (assisted) loan off the board and keeps its contact', () => {
    const cols = closingColumns([loan({ id: 'a1', role: 'assisted', contact_id: 'a' }), loan({ id: 'p1', role: 'primary' }), loan({ id: 'n1', role: null })], NOW)
    expect(cols.flatMap((c) => c.cards.map((k) => k.loan_id)).sort()).toEqual(['n1', 'p1'])
    expect(withoutClosingContacts([{ id: 'a' }], cols).map((r) => r.id)).toEqual(['a'])
  })
  it('breaks closing-date ties by bigger amount first', () => {
    const cols = closingColumns([loan({ id: 's', amount: 100000 }), loan({ id: 'b', amount: 500000 })], NOW)
    expect(cols[0].cards.map((k) => k.loan_id)).toEqual(['b', 's'])
  })
})

describe('withoutClosingContacts', () => {
  it('hides a contact whose loan sits in a Closing column', () => {
    const cols = closingColumns([loan({ id: 'p1', contact_id: 'a' })], NOW)
    expect(withoutClosingContacts([{ id: 'a' }, { id: 'b' }], cols).map((r) => r.id)).toEqual(['b'])
  })
})
