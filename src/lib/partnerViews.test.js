import { describe, it, expect } from 'vitest'
import { attentionReason, inView, isRising, leadDates, partnerStats, viewCounts } from './partnerViews'

// Fake sample data only.
const NOW = new Date('2026-12-21T18:00:00Z') // last 60 days: Oct 23 - Dec 21; before: Aug 24 - Oct 22
const alex = { id: 'P1', contact_id: 'C1', name: 'Alex Agent', email: 'alex@example.test', partner_stage: 'referring', last_touch_at: '2026-12-15T00:00:00Z' }
const lee = { id: 'P2', contact_id: null, name: 'Lee Lister', partner_stage: 'prospect', last_touch_at: null }
const loan = (id, o = {}) => ({ id, business_id: 'bay', stage_group: 'processing', amount: 200000, application_on: null, funded_on: null, scenario_auto: false, scenario_override: null, buyer_agent_name: 'Alex Agent', ...o })
const stats = (data, partners = [alex, lee]) => partnerStats(partners, data, NOW)

describe('partnerStats', () => {
  it('splits leads at the edges of the two 60-day windows', () => {
    const loans = ['2026-12-21', '2026-10-23', '2026-10-22', '2026-08-24', '2026-08-23', '2026-12-22'].map((d, i) => loan(`L${i}`, { application_on: d }))
    expect(stats({ loans }).get('P1')).toMatchObject({ leads: 2, leadsBefore: 2 })
  })

  it('counts a loan once when the partner is both linked and named on it', () => {
    const parties = [{ loan_id: 'L1', partner_id: 'P1', role: 'buyer_agent' }, { loan_id: 'L1', partner_id: 'P1', role: 'referral_partner' }]
    expect(stats({ loans: [loan('L1', { application_on: '2026-12-01' })], parties }).get('P1').leads).toBe(1)
  })

  it('credits a referral partner who is not an agent on the loan', () => {
    const parties = [{ loan_id: 'L1', partner_id: 'P2', role: 'referral_partner' }]
    expect(stats({ loans: [loan('L1', { application_on: '2026-12-01' })], parties }).get('P2')).toMatchObject({ leads: 1, lastLeadOn: '2026-12-01' })
  })

  it('totals funded loans and leaves out scenarios and MPG', () => {
    const loans = [loan('L1', { funded_on: '2026-12-01' }), loan('L2', { funded_on: '2025-01-05', amount: '100000' }),
      loan('L3', { funded_on: '2026-12-01', scenario_auto: true }), loan('L4', { funded_on: '2026-12-01', business_id: 'mpg' })]
    expect(stats({ loans }).get('P1')).toMatchObject({ funded: 2, fundedVolume: 300000, fundedRecent: 1, fundedBefore: 0 })
  })

  it('counts open and overdue tasks by calendar day; due today is not overdue', () => {
    const t = (due_at, o = {}) => ({ contact_id: 'C1', due_at, is_completed: false, ...o })
    const tasks = [t('2026-12-20T00:00:00Z'), t('2026-12-21T00:00:00Z'), t(null), t('2026-12-01T00:00:00Z', { is_completed: true })]
    expect(stats({ tasks }).get('P1')).toMatchObject({ openTasks: 3, overdueTasks: 1 })
    expect(stats({ tasks: [{ ...t('2026-12-01T00:00:00Z'), contact_id: null }] }).get('P2').openTasks).toBe(0)
  })
})

describe('leadDates', () => {
  it('uses the application date, else the earliest milestone that starts a loan', () => {
    const loans = [loan('L1', { application_on: '2026-12-05' }), loan('L2'), loan('L3')]
    const milestones = [
      { loan_id: 'L1', milestone_key: 'preapproved', reached_at: '2026-11-01T06:00:00Z' },
      { loan_id: 'L2', milestone_key: 'disclosed', reached_at: '2026-12-02T06:00:00Z' },
      { loan_id: 'L2', milestone_key: 'preapproved', reached_at: '2026-11-20T06:00:00Z' },
      { loan_id: 'L3', milestone_key: 'funded', reached_at: '2026-12-02T06:00:00Z' },
    ]
    expect([...leadDates(loans, milestones).values()]).toEqual(['2026-12-05', '2026-11-20', null])
  })
})

describe('views', () => {
  it('needs attention: an overdue task on anyone, or a quiet referring or top partner', () => {
    expect(attentionReason(lee, { overdueTasks: 1 }, NOW)).toBe('Task overdue')
    expect(attentionReason(lee, { overdueTasks: 0 }, NOW)).toBeNull()
    expect(attentionReason(alex, { overdueTasks: 0 }, NOW)).toBeNull()
    expect(attentionReason({ ...alex, last_touch_at: '2026-11-21T18:00:00Z' }, { overdueTasks: 0 }, NOW)).toBe('No touch in 30 days')
    expect(attentionReason({ ...alex, partner_stage: 'top_partner', last_touch_at: null }, { overdueTasks: 2 }, NOW)).toBe('2 tasks overdue')
    expect(attentionReason({ ...alex, last_touch_at: null }, undefined, NOW)).toBe('Never contacted')
  })

  it('rising: more leads or more funded loans than the 60 days before', () => {
    expect(isRising({ leads: 2, leadsBefore: 1, fundedRecent: 0, fundedBefore: 0 })).toBe(true)
    expect(isRising({ leads: 0, leadsBefore: 1, fundedRecent: 1, fundedBefore: 0 })).toBe(true)
    expect(isRising({ leads: 1, leadsBefore: 1, fundedRecent: 0, fundedBefore: 0 })).toBe(false)
    expect(isRising(undefined)).toBe(false)
  })

  it('counts each view, and no view shows everyone', () => {
    const ps = [{ ...alex, is_starred: true }, lee]
    const s = stats({ loans: [loan('L1', { application_on: '2026-12-01' })] }, ps)
    expect(viewCounts(ps, s, NOW)).toEqual({ starred: 1, attention: 0, rising: 1 })
    expect(ps.filter((p) => inView(null, p, s.get(p.id), NOW))).toHaveLength(2)
  })
})
