// @vitest-environment jsdom
// Home: greets by first name, links to Today with what's left in the queue, and
// the digest shows the next events and the tasks due today, by the switch.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// A fixed mid-morning: the sample events sit 1-3 hours out and must stay
// today (run late at night they used to roll into tomorrow). Only Date is faked.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date(2026, 11, 16, 10, 0))

const inHours = (h) => new Date(Date.now() + h * 3600_000).toISOString()
const TASKS = [
  { id: 't1', title: 'Send the fee sheet', contact_id: 'c1', contact_name: 'Pat Example', business_id: 'bay', due_at: inHours(-48) },
  { id: 't2', title: 'Follow up on statements', contact_id: 'c2', contact_name: 'Sam Sample', business_id: 'mpg', due_at: inHours(-1) },
  { id: 't3', title: 'Next week call', contact_id: null, contact_name: null, business_id: 'bay', due_at: inHours(24 * 8) },
]
const EVENTS = [
  { id: 'e1', source_account: 'bayway', title: 'Pre-approval review', starts_at: inHours(1), ends_at: inHours(2) },
  { id: 'e2', source_account: 'mpg', title: 'Merchant walk-through', starts_at: inHours(2), ends_at: inHours(3) },
]
let biz = 'all'
let queue = []
const NO_OCCASIONS = { loading: false, error: null, birthdays: [], anniversaries: [], birthdaysOnFile: 0 }
let occasions = NO_OCCASIONS
let goals = { ready: true, goals: [], loading: false, error: null }
let points = { on: false, days: new Map(), loading: false, error: null }

function query(table) {
  const q = {}
  for (const m of ['select', 'eq', 'lt', 'lte', 'gte', 'order', 'limit']) q[m] = () => q
  q.then = (resolve) => resolve({ data: table === 'v_tasks' ? TASKS : [], error: null })
  return q
}

vi.mock('../lib/supabase', () => ({ isDemoMode: false, supabase: { from: (t) => query(t) } }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ userName: 'Jordan Sample' }) }))
vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({ biz, matches: (b) => biz === 'all' || b === biz }),
}))
vi.mock('../lib/usePriorityQueue', () => ({ usePriorityQueue: () => ({ queue }) }))
vi.mock('../lib/useTodayEvents', async (orig) => ({ ...(await orig()), useTodayEvents: () => ({ rows: EVENTS, loading: false, error: null }) }))
vi.mock('../lib/calendar', async (orig) => ({ ...(await orig()), sourceToBiz: (s) => (s === 'mpg' ? 'mpg' : 'bay') }))
vi.mock('../lib/activityLogs', () => ({ usePoints: () => points }))
vi.mock('../lib/goalsData', () => ({ useGoals: () => goals }))
vi.mock('../lib/occasionsData', () => ({ useOccasions: () => occasions }))
vi.mock('../components/PersonSheet', () => ({ openPerson: () => {} }))
vi.mock('../components/PageHeader', () => ({
  default: ({ eyebrow, title, actions }) => <header><span data-eyebrow>{eyebrow}</span><h1>{title}</h1>{actions}</header>,
}))

const { default: Home } = await import('./Home')

let host
async function render() {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(React.createElement(MemoryRouter, null, React.createElement(Home))))
  await act(async () => {})
}

beforeEach(() => {
  document.body.innerHTML = ''
  biz = 'all'
  queue = []
  occasions = NO_OCCASIONS
  points = { on: false, days: new Map(), loading: false, error: null }
})

describe('Home', () => {
  it('greets, links to Today and shows the digest', async () => {
    queue = [{ bucket: 'new_lead' }, { bucket: 'overdue' }, { bucket: 'later' }]
    await render()
    expect(host.querySelector('h1').textContent).toMatch(/^Good (morning|afternoon|evening), Jordan$/)
    const open = host.querySelector('[data-open-today]')
    expect(open.getAttribute('href')).toBe('/today')
    expect(open.textContent).toContain('Open Today · 2 left')

    const next = [...host.querySelectorAll('[data-up-next]')].map((r) => r.textContent)
    expect(next).toHaveLength(2)
    expect(next[0]).toContain('Pre-approval review')

    const tasks = [...host.querySelectorAll('[data-open-task]')].map((r) => r.textContent)
    expect(tasks).toHaveLength(2)
    expect(tasks[0]).toContain('Send the fee sheet')
    expect(tasks[0]).toContain('Pat Example')
    expect(host.textContent).not.toContain('Next week call')
  })

  it('follows the business switch and says when nothing is due', async () => {
    biz = 'mpg'
    await render()
    expect(host.querySelector('[data-open-today]').textContent).toBe('Open Today →')
    expect([...host.querySelectorAll('[data-up-next]')].map((r) => r.textContent).join()).toContain('Merchant walk-through')
    expect(host.querySelectorAll('[data-up-next]')).toHaveLength(1)
    expect(host.querySelectorAll('[data-open-task]')).toHaveLength(1)

    TASKS.splice(0, 2)
    await render()
    expect(host.querySelector('[data-digest="open-tasks"]').textContent).toContain('Nothing due today.')
  })

  it('shows the ring and streak when points are on, and a note on MPG', async () => {
    const { centralDay } = await import('../lib/points')
    const today = centralDay(new Date())
    points = { on: true, loading: false, error: null, days: new Map([[today, { total: 42, buckets: { conversation: 30, in_person: 12, social: 0, fitness: 0 } }]]) }
    await render()
    expect(host.querySelector('[data-daily-progress] svg').getAttribute('aria-label')).toBe('42 of 100 points today')
    expect(host.querySelector('[data-daily-progress]').textContent).toContain('58 to go')
    expect(host.querySelector('[data-streak]')).not.toBeNull()

    biz = 'mpg'
    await render()
    expect(host.querySelector('[data-daily-progress]').textContent).toContain('Points track Bayway work only.')
    expect(host.querySelector('[data-daily-progress] svg')).toBeNull()
  })

  it('lists birthdays and anniversaries, opens the rest, and says why when empty', async () => {
    const row = (kind, i, o = {}) => ({ key: `${kind}:${i}`, contactId: `p${i}`, name: `Person ${i}`, kind, on: '2026-12-16', inDays: 0, years: i, handled: false, ...o })
    occasions = { ...NO_OCCASIONS, anniversaries: [row('anniversary', 1, { handled: true }), row('anniversary', 2), row('anniversary', 3), row('anniversary', 4)] }
    await render()
    const section = () => host.querySelector('[data-digest="anniversaries"]')
    expect(section().querySelectorAll('[data-occasion]')).toHaveLength(3)
    expect(section().textContent).toContain('1 year since closing · Reached out today')
    const all = [...section().querySelectorAll('button')].find((b) => b.textContent === 'All 4')
    await act(async () => all.click())
    expect(section().querySelectorAll('[data-occasion]')).toHaveLength(4)
    expect(host.querySelector('[data-digest="birthdays"]').textContent).toContain('No birthdays on file yet')

    occasions = { ...NO_OCCASIONS, birthdaysOnFile: 5 }
    await render()
    expect(host.querySelector('[data-digest="birthdays"]').textContent).toContain('None this week.')
    biz = 'mpg'
    await render()
    expect(host.querySelector('[data-digest="birthdays"]').textContent).toContain('Tracked for Bayway only.')
  })

  it('shows the first three goals and links to the rest', async () => {
    const goal = (id, o = {}) => ({ id, metric: 'calls', cadence: 'weekly', target: 60, done: 18, pct: 30, status: 'behind', perDay: 14, unit: 'count', label: `Goal ${id}`, ...o })
    points = { on: true, loading: false, error: null, days: new Map() }
    goals = { ready: true, loading: false, error: null, goals: [goal(1), goal(2, { status: 'hit', perDay: null }), goal(3), goal(4)] }
    await render()
    const card = () => host.querySelector('[data-goals]')
    expect(card().querySelectorAll('[data-goal]')).toHaveLength(3)
    expect(card().textContent).toContain('18 of 60 this week')
    expect(card().textContent).toContain('Behind pace · 14 a workday to get there')
    expect(card().querySelector('a').getAttribute('href')).toBe('/reports?tab=effort')

    goals = { ...goals, ready: false }
    await render()
    expect(card()).toBeNull()
    biz = 'mpg'
    await render()
    expect(card().textContent).toContain('Goals track Bayway work only.')
  })

  it('hides the cards when points are off', async () => {
    await render()
    expect(host.querySelector('[data-daily-progress]')).toBeNull()
    expect(host.querySelector('[data-streak]')).toBeNull()
  })
})
