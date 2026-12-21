import { describe, it, expect } from 'vitest'
import {
  agentOnLoan, newFromLoans, whoSentThese, referralRow, searchPartners, partyLinks, NOT_A_REFERRAL,
} from './partnerQueues'

const partner = (o = {}) => ({ id: 'P1', name: 'Alex Agent', email: 'alex@example.test', phone: '7135550100', brokerage: 'Sample Realty', source: 'arive', reviewed_at: null, hidden: false, ...o })
const loan = (o = {}) => ({
  id: 'L1', business_id: 'bay', borrower_name: 'Pat Example', stage: 'Disclosed', stage_group: 'processing',
  application_on: '2026-12-01', amount: 300000, scenario_auto: false, scenario_override: null,
  buyer_agent_name: 'Alex Agent', buyer_agent_email: 'ALEX@example.test', buyer_agent_phone: null,
  seller_agent_name: null, seller_agent_email: null, seller_agent_phone: null, ...o,
})

describe('agentOnLoan', () => {
  it('matches by email, phone or name', () => {
    expect(agentOnLoan(partner(), loan())).toBe(true)
    expect(agentOnLoan(partner({ email: null }), loan({ buyer_agent_email: null, buyer_agent_name: 'X', seller_agent_phone: '(713) 555-0100' }))).toBe(true)
    expect(agentOnLoan(partner({ email: null, phone: null }), loan({ buyer_agent_email: null }))).toBe(true)
    expect(agentOnLoan(partner({ email: null, phone: null, name: 'Other' }), loan())).toBe(false)
  })
})

describe('newFromLoans', () => {
  it('lists Arive-added partners not yet reviewed, with their loans', () => {
    const rows = newFromLoans(
      [partner(), partner({ id: 'P2', source: 'fub' }), partner({ id: 'P3', reviewed_at: '2026-12-20' }), partner({ id: 'P4', hidden: true })],
      [loan(), loan({ id: 'L2', amount: 200000, funded_on: '2026-11-15' }), loan({ id: 'L3', scenario_auto: true })],
    )
    expect(rows.map((r) => r.id)).toEqual(['P1'])
    expect(rows[0]).toMatchObject({ loanCount: 2, loanVolume: 500000, lastLoanOn: '2026-12-01' })
  })
})

describe('whoSentThese', () => {
  it('lists open and funded loans with no referral source', () => {
    const loans = [
      loan(), loan({ id: 'L2', stage_group: 'funded', application_on: '2026-12-05' }), loan({ id: 'L3', stage_group: 'adverse' }),
      loan({ id: 'L4', scenario_override: true }), loan({ id: 'L5' }), loan({ id: 'L6', business_id: 'mpg' }),
    ]
    expect(whoSentThese(loans, ['L5']).map((l) => l.id)).toEqual(['L2', 'L1'])
  })
})

describe('referralRow', () => {
  it('saves a partner, not-a-referral or a typed source', () => {
    expect(referralRow('L1', { partner: partner({ contact_id: 'C9' }) })).toMatchObject({
      loan_id: 'L1', role: 'referral_partner', partner_id: 'P1', contact_id: 'C9', name: 'Alex Agent', company: 'Sample Realty', source: 'manual',
    })
    expect(referralRow('L1', { notReferral: true })).toMatchObject({ partner_id: null, name: NOT_A_REFERRAL })
    expect(referralRow('L1', { source: '  Church friend ' })).toMatchObject({ partner_id: null, name: 'Church friend' })
    expect(referralRow('L1', { source: '  ' })).toBeNull()
  })
})

describe('searchPartners', () => {
  const list = [partner(), partner({ id: 'P2', name: 'Sam Alexander', brokerage: 'Other Co', email: null }), partner({ id: 'P3', name: 'Alexis Hidden', hidden: true })]
  it('finds by name, brokerage, email or phone, name starts first, never hidden ones', () => {
    expect(searchPartners(list, 'alex').map((p) => p.id)).toEqual(['P1', 'P2'])
    expect(searchPartners(list, 'other co').map((p) => p.id)).toEqual(['P2'])
    expect(searchPartners(list, '555-0100').map((p) => p.id)).toEqual(['P1', 'P2'])
    expect(searchPartners(list, '')).toEqual([])
  })
})

describe('partyLinks', () => {
  it('links unlinked agent parties by email, phone, then a unique name', () => {
    const partners = [partner(), partner({ id: 'P2', name: 'Jo Same', email: null, phone: null }), partner({ id: 'P3', name: 'Jo Same', email: null, phone: null })]
    const parties = [
      { id: 'a', role: 'buyer_agent', email: 'alex@example.test', partner_id: null },
      { id: 'b', role: 'listing_agent', phone: '713-555-0100', partner_id: null },
      { id: 'c', role: 'buyer_agent', name: 'Jo Same', partner_id: null },
      { id: 'd', role: 'co_borrower', email: 'alex@example.test', partner_id: null },
      { id: 'e', role: 'buyer_agent', email: 'alex@example.test', partner_id: 'P1' },
    ]
    expect(partyLinks(parties, partners)).toEqual([{ id: 'a', partner_id: 'P1' }, { id: 'b', partner_id: 'P1' }])
  })
})
