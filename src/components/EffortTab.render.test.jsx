// @vitest-environment jsdom
// Reports > Effort: numbers by range, the empty state, MPG, and the goal form.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { dailyPoints } from '../lib/points'
import { goalProgress } from '../lib/goals'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-16T18:00:00Z'))

const call = (day, n) => Array.from({ length: n }, (_, i) => ({ id: `${day}${i}`, business_id: 'bay', type: 'call', direction: 'outbound', outcome: 'Interested', occurred_at: `${day}T17:00:00Z` }))
const ROWS = { activities: [...call('2026-12-15', 13), ...call('2026-12-16', 2), ...call('2026-11-25', 5)], logs: [] }
let biz, points
const saveGoal = vi.fn(async () => {})
const archiveGoal = vi.fn(async () => {})
vi.mock('../lib/supabase', () => ({ isDemoMode: false, supabase: null }))
vi.mock('../context/BusinessContext', () => ({ useBusiness: () => ({ biz }) }))
vi.mock('../lib/activityLogs', () => ({ usePoints: () => points }))
vi.mock('../lib/goalsData', () => ({
  useGoals: (p) => ({ ready: true, loading: false, error: null, goals: [goalProgress({ id: 'g1', metric: 'calls', cadence: 'weekly', target: 60 }, p, '2026-12-16')] }),
  saveGoal: (...a) => saveGoal(...a), archiveGoal: (...a) => archiveGoal(...a),
}))

const { default: EffortTab } = await import('./EffortTab')
const { goalHint } = await import('./GoalsCard')
let host
async function render() {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<MemoryRouter><EffortTab /></MemoryRouter>))
}
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)
const press = (el) => act(async () => el.click())

beforeEach(() => {
  document.body.innerHTML = ''
  biz = 'bay'
  points = { on: true, loading: false, error: null, ...ROWS, days: dailyPoints(ROWS) }
  saveGoal.mockClear()
  archiveGoal.mockClear()
})

describe('EffortTab', () => {
  it('shows the range and follows it everywhere', async () => {
    await render()
    expect(host.textContent).toContain('160')
    expect(host.querySelector('[data-kinds]').textContent).toContain('Call: conversation20160')
    await press(button('7 days'))
    expect(host.querySelector('[data-kinds]').textContent).toContain('Call: conversation15120')
    expect(host.querySelector('[data-points-chart]').getAttribute('aria-label')).toContain('last 7 days')
    expect(host.querySelectorAll('[data-cell="met"]')).toHaveLength(1)
  })
  it('reads a day out with the arrow keys', async () => {
    await render()
    const chart = host.querySelector('[data-points-chart]')
    const left = () => act(async () => chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    await left()
    expect(host.querySelector('[data-chart-tip]').textContent).toContain('Tue, Dec 15104 points')
  })
  it('says what to do when there is nothing yet, and stays Bayway only', async () => {
    points = { ...points, activities: [], days: new Map() }
    await render()
    expect(host.querySelector('[data-effort-empty]').textContent).toBe('Log calls and activities to see your effort here.')
    biz = 'mpg'
    await render()
    expect(host.querySelector('[data-effort-locked]')).not.toBeNull()
    expect(host.querySelector('[data-goals]')).toBeNull()
  })
  it('adds a goal with a suggested target that follows the choice', async () => {
    await render()
    await press(button('+ Goal'))
    const target = () => document.querySelector('input[inputmode="numeric"]')
    expect(target().value).toBe('60')
    await press(button('Daily'))
    expect(target().value).toBe('12')
    await press(button('Save goal'))
    expect(saveGoal).toHaveBeenCalledWith({ metric: 'calls', cadence: 'daily', target: 12 }, undefined)
  })
  it('edits and removes a goal, and keeps the form open when saving fails', async () => {
    await render()
    const ring = host.querySelector('[data-goal="calls"]')
    expect(ring.getAttribute('aria-label')).toBe('Calls made this week: 15 of 60, behind pace. Edit goal')
    await press(ring)
    saveGoal.mockRejectedValueOnce(new Error('You already have that goal. Edit its target instead.'))
    await press(button('Save goal'))
    expect(document.querySelector('[role="alert"]').textContent).toContain('already have that goal')
    await press(button('Remove'))
    expect(archiveGoal).toHaveBeenCalledWith('g1')
  })
  it('says what is left in a way that fits the goal', () => {
    const goal = (metric, cadence, target, o = {}) => goalProgress({ metric, cadence, target }, { loans: [{ id: 'a', funded_on: '2026-01-05' }], milestones: [], ...o }, '2026-12-16')
    expect(goalHint(goal('calls', 'weekly', 60))).toBe('20 a workday to get there')
    expect(goalHint(goal('points', 'daily', 100))).toBe('100 to go')
    expect(goalHint(goal('funded_volume', 'monthly', 1500000))).toBe('$1.5M to go')
    expect(goalHint(goal('locks', 'monthly', 4))).toBe('Waiting for these dates from Arive')
  })
})
