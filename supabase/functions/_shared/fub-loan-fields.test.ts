import { describe, it, expect } from 'vitest'
import { parseMoney, parseRate, parseDate, fubLoanFacts, mergeRefiFacts } from './fub-loan-fields.ts'

const NOW = new Date('2026-12-20T12:00:00Z')

describe('parsers', () => {
  it('reads FUB money, rate and date shapes', () => {
    expect(parseMoney('$350,000')).toBe(350000)
    expect(parseMoney('$1,250,000')).toBe(1250000)
    expect(parseMoney(98000)).toBe(98000)
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('$0')).toBeNull()
    expect(parseMoney('n/a')).toBeNull()
    expect(parseRate('6.50%')).toBe(6.5)
    expect(parseRate('3.125')).toBe(3.125)
    expect(parseRate('0.065')).toBeNull()
    expect(parseRate('65%')).toBeNull()
    expect(parseRate(null)).toBeNull()
    expect(parseDate('2021-06-15', NOW)).toBe('2021-06-15')
    expect(parseDate('6/15/2021', NOW)).toBe('2021-06-15')
    expect(parseDate('2021-02-30', NOW)).toBeNull()
    expect(parseDate('2027-01-05', NOW)).toBeNull()
    expect(parseDate('soon', NOW)).toBeNull()
  })
})

describe('fubLoanFacts', () => {
  const raw = {
    customInterestRate: '6.50%', customTotalLoanAmount: '$320,000', customCAClosingDate: '2023-08-01',
    customPurchasePrice: '$400,000', customMortgageType: 'FHA', customSubjectProperty: '1 Sample Way, Houston, TX',
  }
  it('maps the custom fields', () => {
    expect(fubLoanFacts(raw, NOW)).toEqual({
      rate: 6.5, loanAmount: 320000, closingDate: '2023-08-01', purchasePrice: 400000, loanType: 'FHA',
      subjectProperty: '1 Sample Way, Houston, TX',
    })
  })
  it('gives nothing for a HELOC and no type for Unknown', () => {
    expect(fubLoanFacts({ ...raw, customMortgageType: 'HELOC' }, NOW).rate).toBeNull()
    expect(fubLoanFacts({ ...raw, customMortgageType: 'HELOC' }, NOW).closingDate).toBeNull()
    expect(fubLoanFacts({ ...raw, customMortgageType: 'Unknown' }, NOW)).toMatchObject({ loanType: null, rate: 6.5 })
  })
  it('handles a contact with no custom fields', () => {
    expect(fubLoanFacts({}, NOW)).toMatchObject({ rate: null, loanAmount: null, closingDate: null })
    expect(fubLoanFacts(null, NOW).rate).toBeNull()
  })
})

describe('mergeRefiFacts', () => {
  const fub = { rate: 6.5, loanAmount: 320000, closingDate: '2023-08-01', purchasePrice: 400000, loanType: 'FHA', subjectProperty: null }
  it('fills every gap from FUB when nothing else is known', () => {
    const { facts, sources } = mergeRefiFacts(null, undefined, fub)
    expect(facts).toMatchObject({ recording_date: '2023-08-01', rate_actual: 6.5, orig_loan_amount: 320000, sale_price: 400000, term_months: null })
    expect(sources).toEqual({ recording_date: 'fub', sale_price: 'fub', orig_loan_amount: 'fub', rate_actual: 'fub' })
  })
  it('never overrides the property record or Arive', () => {
    const p = { recording_date: '2023-07-28', orig_loan_amount: 318000, sale_price: 399000, market_value: 450000, county: 'Harris' }
    const funded = { funded_on: '2023-07-31', amount: 319000, rate: 6.375, term_months: 360 }
    const { facts, sources } = mergeRefiFacts(p, funded, fub)
    expect(facts).toMatchObject({
      recording_date: '2023-07-28', orig_loan_amount: 318000, sale_price: 399000, rate_actual: 6.375, term_months: 360,
      market_value: 450000, county: 'Harris',
    })
    expect(sources).toEqual({ recording_date: 'property', sale_price: 'property', orig_loan_amount: 'property', rate_actual: 'arive' })
  })
  it('matches the old behavior when FUB is off', () => {
    const p = { recording_date: '2020-03-02', orig_loan_amount: 250000 }
    const { facts, sources } = mergeRefiFacts(p, undefined, null)
    expect(facts).toMatchObject({ recording_date: '2020-03-02', orig_loan_amount: 250000, rate_actual: null, sale_price: null })
    expect(sources.rate_actual).toBeNull()
  })
  it('uses the closed date when Arive has no funded date', () => {
    expect(mergeRefiFacts(null, { closed_on: '2024-01-10' }, null).facts.recording_date).toBe('2024-01-10')
  })
})

// End to end: FUB fields in the shapes FUB sends (fake values) -> merged
// facts -> estimate with a balance, and refi math that can turn green.
describe('FUB fields to a balance', () => {
  const now = new Date('2026-12-21T12:00:00Z')
  const pmms = [{ week_date: '2022-05-05', rate_30_fixed: 5.27 }, { week_date: '2026-12-17', rate_30_fixed: 6.2 }]
  const raw = { customTotalLoanAmount: '$320,000', customCAClosingDate: '2022-06-10', customInterestRate: '7.125%', customMortgageType: 'Conventional' }

  it('gives a balance from the FUB amount, date and rate', async () => {
    const { estimate } = await import('./opportunity-estimates.ts')
    const { refiMath, remainingMonths } = await import('./refi-math.ts')
    const { facts, sources } = mergeRefiFacts(null, null, fubLoanFacts(raw, now))
    expect(sources).toMatchObject({ orig_loan_amount: 'fub', recording_date: 'fub', rate_actual: 'fub' })
    expect(facts.loan_type).toBe('Conventional')
    const e = estimate(facts, pmms, { now })
    expect(e.est_rate).toBe(7.125)
    expect(e.est_balance).toBeGreaterThan(290000)
    expect(e.est_balance).toBeLessThan(320000)
    const r = refiMath({ rate: e.est_rate, newRate: 6.25, balance: e.est_balance, remainingMonths: remainingMonths(facts.recording_date, facts.term_months, now) })
    expect(r.color).toBe('green')
  })

  it('without an actual rate, uses the PMMS rate at closing and still gives a balance', async () => {
    const { estimate } = await import('./opportunity-estimates.ts')
    const { facts } = mergeRefiFacts(null, null, fubLoanFacts({ ...raw, customInterestRate: '' }, now))
    const e = estimate(facts, pmms, { now })
    expect(e.rate_source).toBe('pmms')
    expect(e.est_balance).not.toBeNull()
  })
})
