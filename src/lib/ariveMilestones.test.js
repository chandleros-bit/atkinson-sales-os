import { describe, it, expect } from 'vitest'
import { statusKey, stageChanged, milestonesFor, partiesFor, matchPartner } from './ariveMilestones'
import { buildPreview, REQUIRED_HEADERS } from './ariveImport'

const NOW = '2026-12-20T18:00:00.000Z'

describe('statusKey', () => {
  it('maps every Arive stage, any case', () => {
    expect(statusKey('Approved w/ Conditions')).toBe('approved_with_conditions')
    expect(statusKey('clear to close')).toBe('clear_to_close')
    expect(statusKey('Loan Funded')).toBe('loan_funded')
    expect(statusKey('Something New')).toBeNull()
    expect(statusKey(null)).toBeNull()
  })
})

describe('milestonesFor', () => {
  const base = { is_new: false, prev_stage: 'Disclosed', stage: 'Disclosed', stage_group: 'processing' }

  it('reads the dated columns the saved report has today', () => {
    const raw = {
      'App/TRID Completed Date': '11/02/2026', 'PreApproval Date': '10/20/2026', Disclosed: '2026-11-03',
      'Lock Date': '11/05/2026', 'Submit to Underwriting': '11/10/2026', 'Approved with Conditions': '11/18/2026',
      'Clear To Close': '12/01/2026', 'Docs Signed / Loan Closed': '12/05/2026', 'Loan Funded': '12/08/2026',
      'Broker Check Received Date': '12/15/2026',
    }
    const keys = milestonesFor({ ...base, raw }, NOW).map((m) => m.milestone_key)
    expect(keys).toEqual([
      'application_complete', 'preapproved', 'locked', 'disclosed', 'submitted_to_uw',
      'approved_with_conditions', 'clear_to_close', 'docs_signed', 'funded', 'broker_check_received',
    ])
    expect(milestonesFor({ ...base, raw }, NOW)[0]).toEqual({
      milestone_key: 'application_complete', reached_at: '2026-11-02T12:00:00.000Z', approximate: false,
    })
  })

  it('reads the TRID Completion Date that replaces App/TRID Completed Date', () => {
    expect(milestonesFor({ ...base, raw: { 'TRID Completion Date': '12/09/2026' } }, NOW)).toEqual([
      { milestone_key: 'application_complete', reached_at: '2026-12-09T12:00:00.000Z', approximate: false },
    ])
  })

  it('skips blank, bad and future dates', () => {
    const raw = { 'Lock Date': '', Disclosed: 'soon', 'Clear To Close': '01/15/2027' }
    expect(milestonesFor({ ...base, raw }, NOW)).toEqual([])
  })

  it('records a stage move at import time when no column dates it', () => {
    const loan = { ...base, prev_stage: 'Disclosed', stage: 'Submitted to UW', raw: {} }
    expect(stageChanged(loan)).toBe(true)
    expect(milestonesFor(loan, NOW)).toEqual([{ milestone_key: 'submitted_to_uw', reached_at: NOW, approximate: true }])
  })

  it('prefers the dated column over the stage move', () => {
    const loan = { ...base, stage: 'Submitted to UW', raw: { 'Submit to Underwriting': '12/18/2026' } }
    expect(milestonesFor(loan, NOW)).toEqual([
      { milestone_key: 'submitted_to_uw', reached_at: '2026-12-18T12:00:00.000Z', approximate: false },
    ])
  })

  it('adds nothing for an unchanged stage', () => {
    expect(milestonesFor({ ...base, raw: {} }, NOW)).toEqual([])
  })

  it('dates a new in-progress loan, but not a new closed one', () => {
    expect(milestonesFor({ is_new: true, stage: 'App Intake', stage_group: 'prospect', raw: {} }, NOW))
      .toEqual([{ milestone_key: 'application_started', reached_at: NOW, approximate: true }])
    expect(milestonesFor({ is_new: true, stage: 'Loan Finalized', stage_group: 'funded', raw: {} }, NOW)).toEqual([])
  })
})

describe('partiesFor and matchPartner', () => {
  const loan = {
    co_borrower_name: 'Sam Sample', co_borrower_email: null,
    buyer_agent_name: 'Alex Agent', buyer_agent_email: 'Alex@Example.test', buyer_agent_phone: '7135550100', buyer_agent_company: 'Sample Realty',
    seller_agent_name: null, seller_agent_email: null, seller_agent_phone: null, seller_agent_company: null,
    raw: { 'Co-Borrower Home Phone': '(713) 555-0199' },
  }

  it('lists the co-borrower and agents that are filled in', () => {
    expect(partiesFor(loan)).toEqual([
      { role: 'co_borrower', name: 'Sam Sample', email: null, phone: '7135550199', company: null },
      { role: 'buyer_agent', name: 'Alex Agent', email: 'Alex@Example.test', phone: '7135550100', company: 'Sample Realty' },
    ])
    expect(partiesFor({ raw: {} })).toEqual([])
  })

  it('matches agents to partners by email, then phone, never the co-borrower', () => {
    const partners = [{ id: 'p1', email: 'alex@example.test', phone: null }, { id: 'p2', email: null, phone: '713-555-0100' }]
    const [co, buyer] = partiesFor(loan)
    expect(matchPartner(buyer, partners)).toBe('p1')
    expect(matchPartner({ ...buyer, email: null }, partners)).toBe('p2')
    expect(matchPartner({ ...buyer, email: null, phone: null }, partners)).toBeNull()
    expect(matchPartner({ ...co, phone: '7135550100' }, partners)).toBeNull()
  })
})

describe('buildPreview marks loans for the extras', () => {
  it('sets is_new, prev_stage and is_scenario', () => {
    const header = REQUIRED_HEADERS
    const row = (id, stage) => ({
      'ARIVE Loan Id': id, 'Stage Name': stage, 'Total Loan Amount': '100000',
      'Primary Loan Officer Name': 'LO', 'Primary Borrower': 'Pat Example',
    })
    const p = buildPreview({
      header, rows: [row('1', 'Disclosed'), row('2', 'Clear To Close')],
      existing: [{ arive_loan_id: '2', stage: 'Approved w/ Conditions', scenario_override: true }],
      contacts: [], loName: 'LO',
    })
    expect(p.loans.map(({ is_new, prev_stage, is_scenario }) => ({ is_new, prev_stage, is_scenario }))).toEqual([
      { is_new: true, prev_stage: null, is_scenario: false },
      { is_new: false, prev_stage: 'Approved w/ Conditions', is_scenario: true },
    ])
  })
})
