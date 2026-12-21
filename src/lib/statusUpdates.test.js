import { describe, it, expect } from 'vitest'
import { BOT, MILESTONES, defaultMatrix, composeStatus, newestByLoan, buildStatusUpdates, expiredBefore, milestoneOf, whoLine } from './statusUpdates'

// Fake sample data only.
const loan = {
  id: 'L1', business_id: 'bay', contact_id: 'C1', borrower_name: 'Pat Sample', borrower_first: 'Pat',
  borrower_email: 'pat@example.com', co_borrower_name: 'Sam Sample', co_borrower_email: 'sam@example.com',
  buyer_agent_name: 'Alex Agent', buyer_agent_email: 'alex@example.com',
  property_address: '123 Test St, Austin, TX 78701', scenario_auto: false, scenario_override: null,
}
const listing = { loan_id: 'L1', role: 'listing_agent', name: 'Lee Lister', email: 'lee@example.com', contact_id: null }
const ms = (key, loan_id = 'L1') => ({ loan_id, milestone_key: key, reached_at: '2026-12-18T12:00:00.000Z' })
const build = (over = {}) => buildStatusUpdates({
  milestones: [ms('clear_to_close')], loans: [loan], parties: [listing], contacts: [], existing: [], ...over,
})

describe('matrix', () => {
  it('turns borrowers and both agents on, but no appraisal news for the listing agent', () => {
    const m = defaultMatrix()
    expect(Object.keys(m)).toHaveLength(MILESTONES.length)
    expect(m.clear_to_close).toEqual({ borrower: true, co_borrower: true, buyer_agent: true, listing_agent: true })
    expect(m.appraisal_waived.listing_agent).toBe(false)
    expect(m.appraisal_ordered.listing_agent).toBe(false)
    expect(m.appraisal_waived.buyer_agent).toBe(true)
  })

  it('leaves appraisal received out: it is a manual send', () => {
    expect(milestoneOf('appraisal_received')).toBeNull()
    expect(milestoneOf('preapproved')).toBeNull()
  })
})

describe('buildStatusUpdates', () => {
  it('drafts one held email per recipient, all noted on the borrower', () => {
    const { rows } = build()
    expect(rows.map((r) => r.meta.role)).toEqual(['borrower', 'co_borrower', 'buyer_agent', 'listing_agent'])
    for (const r of rows) {
      expect(r).toMatchObject({ bot: BOT, business_id: 'bay', draft_type: 'email', status: 'waiting', contact_id: 'C1' })
      expect(r.meta).toMatchObject({ loan_id: 'L1', milestone: 'clear_to_close' })
      expect(r.original_body).toBe(r.body)
    }
    expect(rows[0].to_email).toBe('pat@example.com')
    expect(rows[3].to_email).toBe('lee@example.com')
    expect(rows[0].meta).toMatchObject({ label: 'Clear to close', borrower: 'Pat Sample', headline: 'Status update: Clear to close · borrower' })
  })

  it('writes to clients by first name and to agents with the borrower as first name and last initial', () => {
    const { rows } = build()
    expect(rows[0].body).toMatch(/^Hi Pat,/)
    expect(rows[0].body).toContain("you're clear to close")
    expect(rows[0].subject).toBe('Loan update: 123 Test St · Clear to close')
    expect(rows[2].body).toMatch(/^Hi Alex,/)
    expect(rows[2].body).toContain("Pat S.'s loan on 123 Test St")
    expect(rows[2].body).not.toContain('Sample')
    expect(rows[2].subject).toBe('Pat S. · 123 Test St: Clear to close')
  })

  it('sends only the furthest milestone when several land at once', () => {
    const { rows } = build({ milestones: [ms('submitted_to_uw'), ms('clear_to_close'), ms('appraisal_ordered')] })
    expect(new Set(rows.map((r) => r.meta.milestone))).toEqual(new Set(['clear_to_close']))
  })

  it('follows the matrix: no listing agent on an appraisal milestone', () => {
    const { rows, skipped } = build({ milestones: [ms('appraisal_waived')] })
    expect(rows.map((r) => r.meta.role)).toEqual(['borrower', 'co_borrower', 'buyer_agent'])
    expect(skipped.off).toBe(1)
  })

  it('takes a saved matrix', () => {
    const matrix = defaultMatrix()
    matrix.clear_to_close = { borrower: true, co_borrower: false, buyer_agent: false, listing_agent: false }
    expect(build({ matrix }).rows.map((r) => r.meta.role)).toEqual(['borrower'])
  })

  it('skips people without a usable email', () => {
    const { rows, skipped } = build({ loans: [{ ...loan, co_borrower_email: 'not an email', buyer_agent_email: null }] })
    expect(rows.map((r) => r.meta.role)).toEqual(['borrower', 'listing_agent'])
    expect(skipped.no_email).toBe(2)
  })

  it('falls back to the contact email for the borrower', () => {
    const { rows } = build({ loans: [{ ...loan, borrower_email: null }], contacts: [{ id: 'C1', name: 'Pat Sample', email: 'pat2@example.com' }] })
    expect(rows[0].to_email).toBe('pat2@example.com')
  })

  it('sends one email per address, when two roles share one', () => {
    const { rows } = build({ loans: [{ ...loan, co_borrower_email: 'PAT@example.com' }] })
    expect(rows.map((r) => r.meta.role)).toEqual(['borrower', 'buyer_agent', 'listing_agent'])
  })

  it('skips scenario files and MPG loans', () => {
    expect(build({ loans: [{ ...loan, scenario_auto: true }] }).rows).toEqual([])
    expect(build({ loans: [{ ...loan, scenario_auto: true, scenario_override: false }] }).rows).toHaveLength(4)
    expect(build({ loans: [{ ...loan, business_id: 'mpg' }] }).rows).toEqual([])
  })

  it('drafts each loan, milestone and person once, whatever happened to the last draft', () => {
    const existing = [{ meta: { loan_id: 'L1', milestone: 'clear_to_close', role: 'borrower' } }]
    const { rows, skipped } = build({ existing })
    expect(rows.map((r) => r.meta.role)).toEqual(['co_borrower', 'buyer_agent', 'listing_agent'])
    expect(skipped.already).toBe(1)
  })

  it('ignores milestones that send nothing and loans it cannot find', () => {
    expect(build({ milestones: [ms('preapproved'), ms('clear_to_close', 'L9')] }).rows).toEqual([])
  })
})

describe('newestByLoan and composeStatus', () => {
  it('keeps the furthest milestone per loan', () => {
    const best = newestByLoan([ms('disclosed'), ms('funded'), ms('docs_out'), ms('disclosed', 'L2')])
    expect(best.get('L1').m.key).toBe('funded')
    expect(best.get('L2').m.key).toBe('disclosed')
  })

  it('writes without a street or a name', () => {
    const { subject, body } = composeStatus({ role: 'borrower', m: milestoneOf('funded'), toName: null, borrowerName: null, street: null })
    expect(subject).toBe('Loan update · Funded')
    expect(body).toMatch(/^Hi there,/)
  })
})

describe('whoLine', () => {
  it('names the people on one loan update', () => {
    expect(whoLine(['borrower', 'co_borrower', 'buyer_agent', 'listing_agent'])).toBe('borrower, co-borrower, 2 agents')
    expect(whoLine(['borrower', 'listing_agent'])).toBe('borrower, listing agent')
    expect(whoLine(['buyer_agent'])).toBe("buyer's agent")
  })
})

describe('expiredBefore', () => {
  it('is seven days back', () => {
    expect(expiredBefore(Date.parse('2026-12-20T12:00:00.000Z'))).toBe('2026-12-13T12:00:00.000Z')
  })
})
