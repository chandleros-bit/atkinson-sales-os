import { describe, it, expect } from 'vitest'
import {
  DEFAULT_REFI_RULES, refiMath, payment, remainingMonths, parFor, parIsFresh, rulesFrom,
} from './refi-math.ts'

// Fake sample numbers only.
describe('payment', () => {
  it('matches the standard amortization formula', () => {
    expect(Math.round(payment(300000, 6, 360))).toBe(1799)
    expect(payment(120000, 0, 360)).toBeCloseTo(333.33, 2)
    expect(payment(5000, 6, 0)).toBe(5000)
  })
})

describe('refiMath', () => {
  const base = { rate: 7, newRate: 6.25, balance: 300000, remainingMonths: 336 }

  it('works out drop, costs, savings, payback and comp', () => {
    const r = refiMath(base)
    const expected = Math.round(payment(300000, 7, 336) - payment(303000, 6.25, 360))
    expect(r).toMatchObject({ drop: 0.75, costs: 3000, newAmount: 303000, savings: expected, comp: 4545, color: 'green' })
    expect(r.paybackMonths).toBe(Math.ceil(3000 / expected))
    expect(r.paybackMonths).toBeLessThanOrEqual(48)
  })

  it('is red when the rate went up (a negative drop)', () => {
    const r = refiMath({ ...base, newRate: 7.5 })
    expect(r.drop).toBe(-0.5)
    expect(r.color).toBe('red')
    expect(r.why).toBe('No monthly savings')
  })

  it('is yellow when the drop is just under the limit but payback passes', () => {
    const r = refiMath({ ...base, newRate: 6.625 })
    expect(r.drop).toBe(0.375)
    expect(r.paybackMonths).toBeLessThanOrEqual(48)
    expect(r.color).toBe('yellow')
    expect(r.why).toBe('Rate drop a little small')
  })

  it('is red when the drop is well under the limit', () => {
    expect(refiMath({ ...base, newRate: 6.8 }).color).toBe('red')
  })

  it('is yellow when the drop passes and payback is a little long, red when far too long', () => {
    // A small balance makes $3,000 of costs slow to earn back.
    const near = refiMath({ rate: 7, newRate: 6.5, balance: 100000, remainingMonths: 300 })
    expect(near.paybackMonths).toBeGreaterThan(48)
    expect(near.paybackMonths).toBeLessThanOrEqual(60)
    expect(near.color).toBe('yellow')
    const far = refiMath({ rate: 7, newRate: 6.5, balance: 60000, remainingMonths: 300 })
    expect(far.paybackMonths).toBeGreaterThan(60)
    expect(far.color).toBe('red')
    expect(far.why).toBe('Payback too long')
  })

  it('with no balance, judges the drop alone and never calls it green', () => {
    expect(refiMath({ rate: 7, newRate: 6.25, balance: null })).toMatchObject({
      drop: 0.75, savings: null, paybackMonths: null, comp: null, color: 'yellow', why: 'Rate drop passes; balance unknown',
    })
    expect(refiMath({ rate: 7, newRate: 6.75 }).color).toBe('red')
  })

  it('returns no color without a rate or a par rate', () => {
    expect(refiMath({ rate: null, newRate: 6 })).toMatchObject({ color: null, why: 'No current rate' })
    expect(refiMath({ rate: 7, newRate: undefined })).toMatchObject({ color: null, why: 'No par rate' })
  })

  it('uses the rules it is given', () => {
    const rules = { ...DEFAULT_REFI_RULES, cost_flat: 0, cost_pct: 1, comp_pct: 2 }
    const r = refiMath({ ...base, rules })
    expect(r).toMatchObject({ costs: 3000, newAmount: 303000, comp: 6060 })
  })
})

describe('remainingMonths', () => {
  const now = new Date('2026-12-20T12:00:00Z')
  it('takes whole months since closing off the term', () => {
    expect(remainingMonths('2024-12-15', 360, now)).toBe(336)
    expect(remainingMonths('2024-12-25', 360, now)).toBe(337)
    expect(remainingMonths('2024-12-15', null, now)).toBe(336)
    expect(remainingMonths('1980-01-01', 360, now)).toBe(0)
    expect(remainingMonths(null, 360, now)).toBeNull()
  })
})

describe('par rates and rules', () => {
  const par = { on: '2026-12-18', rates: { conventional: 6.25, fha: 5.875, va: null } }
  it('picks the par rate for the loan type, falling back to conventional', () => {
    expect(parFor(par, 'FHA')).toBe(5.875)
    expect(parFor(par, 'VA')).toBe(6.25)
    expect(parFor(par, 'Conventional')).toBe(6.25)
    expect(parFor(par, null)).toBe(6.25)
    expect(parFor({ rates: {} }, 'FHA')).toBeNull()
  })
  it('counts a par rate as fresh for four days', () => {
    expect(parIsFresh(par, '2026-12-18')).toBe(true)
    expect(parIsFresh(par, '2026-12-22')).toBe(true)
    expect(parIsFresh(par, '2026-12-23')).toBe(false)
    expect(parIsFresh(par, '2026-12-17')).toBe(false)
    expect(parIsFresh(null, '2026-12-18')).toBe(false)
    expect(parIsFresh({ on: 'soon' }, '2026-12-18')).toBe(false)
  })
  it('fills rules from settings, ignoring bad values', () => {
    expect(rulesFrom(null)).toEqual(DEFAULT_REFI_RULES)
    expect(rulesFrom({ rules: { comp_pct: 2, cost_flat: -5, min_drop: 'x' as unknown as number } })).toEqual({ ...DEFAULT_REFI_RULES, comp_pct: 2 })
  })
})
