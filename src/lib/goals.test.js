import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { CADENCES, GOAL_METRICS, buildGoal, goalDone, goalProgress, periodFor, workdaysIn } from './goals'

const call = (at, o = {}) => ({ business_id: 'bay', type: 'call', direction: 'outbound', occurred_at: at, outcome: 'No Answer', ...o })
const calls = (day, n, o) => Array.from({ length: n }, () => call(`${day}T17:00:00Z`, o))

describe('periodFor', () => {
  it('runs a week Monday to Sunday and a month to its last day', () => {
    expect(periodFor('daily', '2026-12-16')).toEqual({ from: '2026-12-16', to: '2026-12-16' })
    expect(periodFor('weekly', '2026-12-16')).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    expect(periodFor('weekly', '2026-12-20')).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    expect(periodFor('weekly', '2027-01-01')).toEqual({ from: '2026-12-28', to: '2027-01-03' })
    expect(periodFor('monthly', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })
  it('counts workdays without weekends and bank holidays', () => {
    expect(workdaysIn('2026-12-14', '2026-12-20')).toBe(5)
    expect(workdaysIn('2026-12-21', '2026-12-27')).toBe(4) // Christmas is a Friday
  })
})

describe('goalDone', () => {
  const day = { from: '2026-12-16', to: '2026-12-16' }
  it('counts calls made, conversations and meetings set', () => {
    const activities = [
      call('2026-12-16T15:00:00Z'), call('2026-12-16T15:00:00Z', { outcome: 'Interested' }),
      call('2026-12-16T15:00:00Z', { outcome: 'Interested', notes: 'Meeting set for Friday' }),
      call('2026-12-16T15:00:00Z', { direction: 'inbound', outcome: null }),
      call('2026-12-16T15:00:00Z', { type: 'text' }), call('2026-12-16T15:00:00Z', { business_id: 'mpg' }),
      call('2026-12-17T07:00:00Z'), // 1 AM Central on the 17th
      call('2026-12-17T05:30:00Z'), // 11:30 PM Central on the 16th
    ]
    expect(goalDone('calls', { activities }, day)).toBe(4)
    expect(goalDone('conversations', { activities }, day)).toBe(3)
    expect(goalDone('meetings_set', { activities }, day)).toBe(1)
  })
  it('counts points like the ring, and in-person logs', () => {
    const logs = [
      { kind: 'face_to_face', occurred_at: '2026-12-16T15:00:00Z' }, { kind: 'social_post', occurred_at: '2026-12-16T15:00:00Z' },
      ...Array.from({ length: 3 }, () => ({ kind: 'workout', duration_band: 60, occurred_at: '2026-12-16T15:00:00Z' })),
    ]
    expect(goalDone('points', { logs, activities: [call('2026-12-16T15:00:00Z')] }, day)).toBe(12 + 4 + 16 + 1)
    expect(goalDone('in_person', { logs }, day)).toBe(1)
  })
  it('counts loans by their dates and milestones, never scenarios or MPG', () => {
    const month = { from: '2026-12-01', to: '2026-12-31' }
    const loans = [
      { id: 'a', business_id: 'bay', amount: 250000, funded_on: '2026-12-04', application_on: '2026-11-02' },
      { id: 'b', business_id: 'bay', amount: 300000, funded_on: '2026-12-31', application_on: '2026-12-02' },
      { id: 'c', business_id: 'bay', amount: 900000, funded_on: '2026-12-05', scenario_auto: true },
      { id: 'd', business_id: 'mpg', amount: 900000, funded_on: '2026-12-05' },
      { id: 'e', business_id: 'bay', amount: 100000, funded_on: null },
    ]
    const at = '2026-12-03T12:00:00Z'
    const milestones = [
      { loan_id: 'a', milestone_key: 'locked', reached_at: at }, { loan_id: 'c', milestone_key: 'locked', reached_at: at },
      { loan_id: 'b', milestone_key: 'credit_pulled', reached_at: at }, { loan_id: 'b', milestone_key: 'locked', reached_at: '2026-11-30T12:00:00Z' },
    ]
    expect(goalDone('fundings', { loans }, month)).toBe(2)
    expect(goalDone('funded_volume', { loans }, month)).toBe(550000)
    expect(goalDone('applications', { loans }, month)).toBe(1)
    expect(goalDone('locks', { loans, milestones }, month)).toBe(1)
    expect(goalDone('credit_pulls', { loans, milestones }, month)).toBe(1)
  })
})

describe('goalProgress', () => {
  const weekly = { id: 'g', metric: 'calls', cadence: 'weekly', target: 60 }
  const at = (today, done) => goalProgress(weekly, { activities: calls('2026-12-14', done) }, today)
  it('is on pace on Monday, then expects a fifth of the target per finished workday', () => {
    expect(at('2026-12-14', 0)).toMatchObject({ status: 'pace', perDay: 12, pct: 0 })
    expect(at('2026-12-15', 12)).toMatchObject({ status: 'pace', perDay: 12, pct: 20 })
    expect(at('2026-12-15', 11).status).toBe('behind')
    expect(at('2026-12-18', 40)).toMatchObject({ status: 'behind', perDay: 20 })
    expect(at('2026-12-19', 59)).toMatchObject({ status: 'behind', perDay: 1, pct: 98 })
  })
  it('is done at the target and never shows more than 100%', () => {
    expect(at('2026-12-15', 75)).toMatchObject({ status: 'hit', perDay: null, pct: 100, done: 75 })
  })
  it('never calls a daily goal behind while the day is open', () => {
    expect(goalProgress({ metric: 'points', cadence: 'daily', target: 100 }, {}, '2026-12-16')).toMatchObject({ status: 'pace', done: 0, perDay: 100 })
  })
  it('shares a month by its workdays and reads a target stored as text', () => {
    expect(goalProgress({ metric: 'calls', cadence: 'monthly', target: '220' }, {}, '2026-12-01').perDay).toBe(10) // 22 workdays
  })
  it('waits for milestone dates instead of calling the goal behind for good', () => {
    const lock = { metric: 'locks', cadence: 'monthly', target: 4 }
    expect(goalProgress(lock, { loans: [], milestones: [] }, '2026-12-16').waiting).toBe(true)
    expect(goalProgress(lock, { loans: [], milestones: [{ loan_id: 'x', milestone_key: 'locked', reached_at: '2026-01-01T12:00:00Z' }] }, '2026-12-16').waiting).toBe(false)
    // Funded dates are there, application dates aren't.
    const loans = [{ id: 'a', funded_on: '2026-01-05', application_on: null }]
    expect(goalProgress({ metric: 'fundings', cadence: 'monthly', target: 4 }, { loans }, '2026-12-16').waiting).toBe(false)
    expect(goalProgress({ metric: 'applications', cadence: 'monthly', target: 4 }, { loans }, '2026-12-16').waiting).toBe(true)
    expect(goalProgress({ metric: 'calls', cadence: 'monthly', target: 4 }, {}, '2026-12-16').waiting).toBe(false)
  })
})

describe('buildGoal', () => {
  it('reads a typed number and says what is wrong', () => {
    expect(buildGoal({ metric: 'funded_volume', cadence: 'monthly', target: ' $1,500,000 ' })).toEqual({ metric: 'funded_volume', cadence: 'monthly', target: 1500000 })
    expect(() => buildGoal({ metric: 'nope', cadence: 'weekly', target: 1 })).toThrow('Pick what to count')
    expect(() => buildGoal({ metric: 'calls', cadence: 'yearly', target: 1 })).toThrow('Pick daily')
    for (const target of ['', '0', 'ten', '-4', null]) expect(() => buildGoal({ metric: 'calls', cadence: 'weekly', target })).toThrow('1 or more')
    expect(() => buildGoal({ metric: 'calls', cadence: 'weekly', target: '4.5' })).toThrow('whole number')
  })
  it('matches what the database accepts', () => {
    const sql = readFileSync('supabase/migrations/0105_goals.sql', 'utf8')
    const list = (col) => sql.match(new RegExp(`${col} in \\(([^)]*)\\)`))[1].match(/\w+/g)
    expect(list('metric').sort()).toEqual(GOAL_METRICS.map((m) => m.key).sort())
    expect(list('cadence')).toEqual(CADENCES.map((c) => c.key))
  })
})
