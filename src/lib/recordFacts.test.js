import { describe, it, expect } from 'vitest'
import { QUICK_FIELDS, MPG_FIELDS, matchLoan, factsFor, zohoValue, quickFactsMap } from './recordFacts'

const NOW = new Date('2026-12-10T09:00:00').getTime()
const loan = (o = {}) => ({
  id: 'L1', contact_id: 'c1', amount: 384000, purpose: 'Purchase', loan_type: 'Conventional', term_months: 360,
  lock_expires_on: '2026-12-20', lender: 'UWM', firm_closing_on: '2026-12-29', last_seen_at: '2026-12-09T14:00:00Z',
  updated_at: '2026-12-09T14:00:00Z', scenario_auto: false, scenario_override: null, ...o,
})

describe('matchLoan', () => {
  it('picks the newest real loan for the contact', () => {
    const loans = [loan({ id: 'old', updated_at: '2026-01-01' }), loan({ id: 'new' }), loan({ id: 'sc', scenario_auto: true, updated_at: '2026-12-30' }), loan({ id: 'x', contact_id: 'c2' })]
    expect(matchLoan(loans, 'c1').id).toBe('new')
    expect(matchLoan(loans, 'c9')).toBeNull()
  })
})

describe('factsFor', () => {
  it('Bayway with an Arive file: read-only loan facts, labeled with the import date', () => {
    const f = factsFor({ biz: 'bay', loan: loan(), quick: { program: 'FHA' }, source: 'Zillow', now: NOW })
    expect(f.mode).toBe('arive')
    expect(f.note).toBe('From Arive, imported Dec 9')
    expect(f.items.map((i) => [i.label, i.value])).toEqual([
      ['Loan amount', '$384,000'],
      ['Purpose', 'Purchase'],
      ['Program', 'Conventional 30 yr'],
      ['Rate lock', 'Locked, expires Dec 20'],
      ['Lender', 'UWM'],
      ['Target close', 'Dec 29'],
      ['Source', 'Zillow'],
    ])
    expect(f.items.every((i) => !i.editable)).toBe(true)
  })
  it('says when a lock has expired or is missing', () => {
    expect(factsFor({ biz: 'bay', loan: loan({ lock_expires_on: '2026-12-01' }), now: NOW }).items[3].value).toBe('Expired Dec 1')
    expect(factsFor({ biz: 'bay', loan: loan({ lock_expires_on: null }), now: NOW }).items[3].value).toBe('Not locked')
  })
  it('Bayway with no Arive file: the four quick fields, editable', () => {
    const f = factsFor({ biz: 'bay', loan: null, quick: { program: 'FHA' }, source: 'Zillow', now: NOW })
    expect(f.mode).toBe('quick')
    expect(f.items.map((i) => i.key)).toEqual(['price_range', 'program', 'timeline', 'credit_range', 'source'])
    expect(f.items.find((i) => i.key === 'program')).toMatchObject({ value: 'FHA', editable: true, options: QUICK_FIELDS[1].options })
    expect(f.items.at(-1)).toMatchObject({ key: 'source', editable: false })
  })
  it('MPG: Zoho fields, editable except Source', () => {
    const raw = { Monthly_Volume_1: 42000, Current_Processor: 'Square', Dual_Pricing: true, Statement_Status: '-None-', Software: 'Toast', Lead_Source: 'Facebook' }
    const f = factsFor({ biz: 'mpg', raw, now: NOW })
    expect(f.mode).toBe('zoho')
    expect(f.items.map((i) => [i.key, i.value, i.editable])).toEqual([
      ['Monthly_Volume_1', '$42,000', true],
      ['Current_Processor', 'Square', true],
      ['Dual_Pricing', 'Dual pricing', true],
      ['Statement_Status', '', true],
      ['Software', 'Toast', true],
      ['Lead_Source', 'Facebook', false],
    ])
  })
})

describe('zohoValue', () => {
  it('turns the shown value back into what Zoho stores', () => {
    expect(zohoValue('Monthly_Volume_1', '$42,500')).toBe(42500)
    expect(zohoValue('Monthly_Volume_1', '')).toBeNull()
    expect(zohoValue('Dual_Pricing', 'Dual pricing')).toBe(true)
    expect(zohoValue('Dual_Pricing', 'Standard')).toBe(false)
    expect(zohoValue('Current_Processor', 'Clover')).toBe('Clover')
    expect(zohoValue('Software', '  ')).toBeNull()
  })
})

describe('quickFactsMap', () => {
  it('maps rows to field -> value', () => {
    expect(quickFactsMap([{ field: 'program', value: 'VA' }, { field: 'timeline', value: 'Now' }])).toEqual({ program: 'VA', timeline: 'Now' })
  })
})

it('MPG_FIELDS mark Lead_Source read-only only', () => {
  expect(MPG_FIELDS.filter((f) => f.readOnly).map((f) => f.key)).toEqual(['Lead_Source'])
})

describe('matchLoan ranking', () => {
  it('skips assisted loans and scenarios', () => {
    expect(matchLoan([loan({ id: 'a', role: 'assisted' })], 'c1')).toBeNull()
  })
  it('ranks open loans above a newer withdrawn or funded one', () => {
    const loans = [
      loan({ id: 'open', stage_group: 'processing', updated_at: '2026-11-01' }),
      loan({ id: 'wd', stage_group: 'withdrawn', updated_at: '2026-12-01' }),
      loan({ id: 'fd', stage_group: 'funded', updated_at: '2026-12-05' }),
    ]
    expect(matchLoan(loans, 'c1').id).toBe('open')
    expect(matchLoan(loans.slice(1), 'c1').id).toBe('fd')
  })
  it('breaks a tie on id', () => {
    const loans = [loan({ id: 'a' }), loan({ id: 'b' })]
    expect(matchLoan(loans, 'c1').id).toBe('b')
    expect(matchLoan([...loans].reverse(), 'c1').id).toBe('b')
  })
  it('handles null and empty', () => {
    expect(matchLoan(null, 'c1')).toBeNull()
    expect(matchLoan([], 'c1')).toBeNull()
  })
})

describe('zohoValue validation (NaN marks invalid, null clears)', () => {
  it('accepts plain currency and rejects junk', () => {
    expect(zohoValue('Monthly_Volume_1', ' $1,200.50 ')).toBe(1200.5)
    expect(zohoValue('Monthly_Volume_1', '42000')).toBe(42000)
    for (const bad of ['abc', '42k', '-5', '1e5']) expect(zohoValue('Monthly_Volume_1', bad)).toBeNaN()
  })
  it('rejects picklist values not in the options', () => {
    expect(zohoValue('Current_Processor', 'Nonsense')).toBeNaN()
    expect(zohoValue('Dual_Pricing', 'Maybe')).toBeNaN()
    expect(zohoValue('Software', 'Anything')).toBe('Anything')
  })
})

describe('import date and display details', () => {
  it('formats a timestamp in local time, not UTC', () => {
    const local = new Date(2026, 11, 9, 22, 30)
    const f = factsFor({ biz: 'bay', loan: loan({ last_seen_at: local.toISOString() }), now: NOW })
    expect(f.note).toBe('From Arive, imported Dec 9')
  })
  it('mpg object values show name or value; bool only true/false', () => {
    const f = factsFor({ biz: 'mpg', raw: { Current_Processor: { name: 'Square' }, Statement_Status: { value: 'Uploaded' }, Dual_Pricing: 'yes', Software: { x: 1 } } })
    const by = Object.fromEntries(f.items.map((i) => [i.key, i.value]))
    expect(by).toMatchObject({ Current_Processor: 'Square', Statement_Status: 'Uploaded', Dual_Pricing: '', Software: '' })
  })
  it('adds an unknown current picklist value to the options', () => {
    const f = factsFor({ biz: 'mpg', raw: { Current_Processor: 'Heartland' } })
    expect(f.items.find((i) => i.key === 'Current_Processor').options).toContain('Heartland')
  })
  it('treats null quick and raw like undefined', () => {
    expect(factsFor({ biz: 'bay', quick: null, now: NOW }).mode).toBe('quick')
    expect(factsFor({ biz: 'mpg', raw: null }).mode).toBe('zoho')
    expect(factsFor({ biz: 'mpg', raw: undefined }).items.every((i) => i.value === '')).toBe(true)
  })
  it('funded loans show Funded date and no lock; odd terms show months', () => {
    const f = factsFor({ biz: 'bay', loan: loan({ funded_on: '2026-12-05', term_months: 18 }), now: NOW })
    expect(f.items[2].value).toBe('Conventional 18 mo')
    expect(f.items[3].value).toBe('—')
    expect(f.items[5].value).toBe('Funded Dec 5')
  })
  it('missing amount, lender and purpose show a dash; a lock expiring today is Locked', () => {
    const f = factsFor({ biz: 'bay', loan: loan({ amount: null, lender: null, purpose: null, lock_expires_on: '2026-12-10' }), now: NOW })
    expect([f.items[0].value, f.items[1].value, f.items[4].value]).toEqual(['—', '—', '—'])
    expect(f.items[3].value).toBe('Locked, expires Dec 10')
  })
})
