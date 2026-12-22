import { describe, it, expect, vi, beforeEach } from 'vitest'

let replies, reads
const query = (table) => {
  const q = {}
  for (const m of ['select', 'is', 'in', 'eq', 'order', 'limit', 'range', 'insert', 'update']) q[m] = () => q
  q.then = (ok, no) => { reads.push(table); return Promise.resolve(replies[table] ?? { data: [], error: null }).then(ok, no) }
  return q
}
vi.mock('./supabase', () => ({ isDemoMode: false, supabase: { from: (t) => query(t) } }))
const { loadGoals, saveGoal } = await import('./goalsData')

beforeEach(() => {
  replies = {}
  reads = []
  globalThis.window = { dispatchEvent: vi.fn() }
})
const goal = (metric) => ({ id: metric, metric, cadence: 'weekly', target: 5 })

describe('goalsData', () => {
  it('reads loans and milestones only when a goal counts them', async () => {
    replies.goals = { data: [goal('calls')], error: null }
    await loadGoals()
    expect(reads).toEqual(['goals'])
    reads = []
    replies.goals = { data: [goal('fundings')], error: null }
    await loadGoals()
    expect(reads).toEqual(['goals', 'loans'])
    reads = []
    replies.goals = { data: [goal('locks')], error: null }
    await loadGoals()
    expect(reads.sort()).toEqual(['goals', 'loan_milestones', 'loans'])
  })
  it('hides goals before the migration but reports a real failure', async () => {
    replies.goals = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.goals' in the schema cache" } }
    expect(await loadGoals()).toMatchObject({ ready: false, goals: [] })
    await expect(saveGoal(goal('calls'))).rejects.toThrow('migration 0105')
    replies.goals = { data: null, error: { code: '500', message: 'boom' } }
    await expect(loadGoals()).rejects.toMatchObject({ message: 'boom' })
  })
  it('says a doubled goal in plain words', async () => {
    replies.goals = { data: null, error: { code: '23505', message: 'duplicate key value' } }
    await expect(saveGoal(goal('calls'))).rejects.toThrow('You already have that goal')
  })
})
