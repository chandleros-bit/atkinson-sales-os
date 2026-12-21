import { describe, it, expect } from 'vitest'
import {
  BOT, buildPartnerUpdates, clientLine, composePartnerUpdate, dayLabel, matchPartner, shortName, stageWords,
} from './partner-update.ts'

// Fake sample data only.
const WEEK = '2026-12-24'
const loan = (o = {}) => ({
  id: 'L1', business_id: 'bay', stage: 'Clear to close', stage_group: 'closing',
  borrower_first: 'Pat', borrower_name: 'Pat Example', firm_closing_on: '2026-12-31',
  scenario_auto: false, scenario_override: null,
  buyer_agent_name: 'Alex Agent', buyer_agent_email: null, buyer_agent_phone: null,
  seller_agent_name: null, seller_agent_email: null, seller_agent_phone: null, ...o,
})
const partners = [
  { id: 'P1', contact_id: 'C9', name: 'Alex Agent', email: 'alex@example.test', phone: '713-555-0100', hidden: false },
  { id: 'P2', contact_id: null, name: 'Lee Lister', email: 'lee@example.test', phone: null, hidden: false },
]
const base = { loans: [loan()], parties: [], partners, existing: [], week: WEEK }

describe('lines', () => {
  it('shows first name and last initial, stage in plain words and the closing day', () => {
    expect(shortName('Pat', 'Pat Example')).toBe('Pat E.')
    expect(shortName(null, 'Sam')).toBe('Sam')
    expect(shortName(null, null)).toBe('Client')
    expect(dayLabel('2026-12-31')).toBe('Thu 12/31')
    expect(stageWords('Submitted to UW')).toBe('With underwriting')
    expect(stageWords('Something new')).toBe('In progress')
    expect(clientLine(loan(), WEEK)).toBe('Pat E. · Clear to close · closing Thu 12/31')
    expect(clientLine(loan({ firm_closing_on: '2026-12-01' }), WEEK)).toBe('Pat E. · Clear to close')
  })

  it('writes the email without amounts, rates or addresses', () => {
    const { subject, body } = composePartnerUpdate({ first: 'Alex', lines: ['Pat E. · Clear to close'] })
    expect(subject).toBe('Weekly update on our shared client')
    expect(body).toMatch(/^Hi Alex,/)
    expect(body).toContain('- Pat E. · Clear to close')
    expect(body).not.toMatch(/\$|%/)
  })
})

describe('matchPartner', () => {
  it('matches by id, email, phone, then an exact unique name', () => {
    expect(matchPartner({ partner_id: 'P2' }, partners)?.id).toBe('P2')
    expect(matchPartner({ email: 'ALEX@example.test' }, partners)?.id).toBe('P1')
    expect(matchPartner({ phone: '(713) 555-0100' }, partners)?.id).toBe('P1')
    expect(matchPartner({ name: ' alex  agent ' }, partners)?.id).toBe('P1')
    expect(matchPartner({ name: 'Alex' }, partners)).toBeNull()
    expect(matchPartner({ name: 'Alex Agent' }, [...partners, { id: 'P3', name: 'Alex Agent', email: 'x@example.test' }])).toBeNull()
  })
})

describe('buildPartnerUpdates', () => {
  it('drafts one email per partner, sent to the partner and noted on their contact', () => {
    const { rows } = buildPartnerUpdates(base)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      bot: BOT, business_id: 'bay', draft_type: 'email', status: 'waiting', contact_id: 'C9',
      to_name: 'Alex Agent', to_email: 'alex@example.test',
    })
    expect(rows[0].meta).toMatchObject({ week: WEEK, partner_key: 'p:P1', partner_id: 'P1', loan_ids: ['L1'] })
    expect(rows[0].body).toContain('- Pat E. · Clear to close · closing Thu 12/31')
    expect(rows[0].body).not.toContain('Example')
  })

  it('puts all of a partner\'s shared clients in one email, soonest closing first', () => {
    const loans = [loan({ id: 'L1', firm_closing_on: '2027-01-15' }), loan({ id: 'L2', borrower_first: 'Sam', borrower_name: 'Sam Sample', firm_closing_on: '2026-12-30', stage: 'Docs out' })]
    const { rows } = buildPartnerUpdates({ ...base, loans })
    expect(rows).toHaveLength(1)
    expect(rows[0].subject).toBe('Weekly update on our shared clients')
    expect(rows[0].body.indexOf('Sam S.')).toBeLessThan(rows[0].body.indexOf('Pat E.'))
  })

  it('uses loan_parties when there are any, including referral partners', () => {
    const parties = [{ loan_id: 'L1', role: 'referral_partner', partner_id: 'P2' }]
    const { rows } = buildPartnerUpdates({ ...base, parties })
    expect(rows.map((r) => r.to_email)).toEqual(['lee@example.test'])
  })

  it('sends to an unmatched agent who has an email, without a FUB contact', () => {
    const { rows } = buildPartnerUpdates({ ...base, loans: [loan({ buyer_agent_name: 'New Person', buyer_agent_email: 'new@example.test' })] })
    expect(rows[0]).toMatchObject({ to_email: 'new@example.test', contact_id: null })
    expect(rows[0].meta.partner_key).toBe('e:new@example.test')
  })

  it('skips agents with no email anywhere, hidden partners, scenarios, closed and MPG loans', () => {
    expect(buildPartnerUpdates({ ...base, loans: [loan({ buyer_agent_name: 'Nobody Known' })] }).skipped.no_email).toBe(1)
    expect(buildPartnerUpdates({ ...base, partners: partners.map((p) => ({ ...p, hidden: true })) }).rows).toEqual([])
    expect(buildPartnerUpdates({ ...base, loans: [loan({ scenario_auto: true })] }).rows).toEqual([])
    expect(buildPartnerUpdates({ ...base, loans: [loan({ stage_group: 'funded' })] }).rows).toEqual([])
    expect(buildPartnerUpdates({ ...base, loans: [loan({ business_id: 'mpg' })] }).rows).toEqual([])
  })

  it('drafts each partner once a week, and not while last week\'s is still waiting', () => {
    const thisWeek = [{ status: 'skipped', meta: { week: WEEK, partner_key: 'p:P1' } }]
    expect(buildPartnerUpdates({ ...base, existing: thisWeek })).toMatchObject({ rows: [], skipped: { already_drafted: 1 } })
    const waiting = [{ status: 'waiting', meta: { week: '2026-12-17', partner_key: 'p:P1' } }]
    expect(buildPartnerUpdates({ ...base, existing: waiting }).rows).toEqual([])
    const lastWeekDone = [{ status: 'approved', meta: { week: '2026-12-17', partner_key: 'p:P1' } }]
    expect(buildPartnerUpdates({ ...base, existing: lastWeekDone }).rows).toHaveLength(1)
  })
})

describe('FUB note target', () => {
  it('uses the loan party\'s own contact when the partner isn\'t saved', () => {
    const parties = [{ loan_id: 'L1', role: 'buyer_agent', contact_id: 'C5', name: 'Kim New', email: 'kim@example.test' }]
    const { rows } = buildPartnerUpdates({ ...base, parties })
    expect(rows[0]).toMatchObject({ to_email: 'kim@example.test', contact_id: 'C5' })
  })
})
