// @vitest-environment jsdom
// usePriorityRules: just the quiet and stuck limits from the shared Up Next
// store, without building the queue. It must start the shared load itself.
import { describe, it, expect, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const tables = []
function query(table) {
  tables.push(table)
  const q = {}
  for (const m of ['select', 'eq', 'order', 'range', 'gte', 'or', 'limit', 'in']) q[m] = () => q
  q.maybeSingle = async () => (table === 'settings' ? { data: { value: { quiet_days: 9 } }, error: null } : { data: null, error: null })
  q.then = (resolve) => resolve({ data: [], error: null })
  return q
}
vi.mock('./supabase', () => ({ isDemoMode: false, supabase: { from: (t) => query(t) } }))
vi.mock('./useLeadRatings', () => ({ useLeadRatings: () => new Map() }))

const { usePriorityRules } = await import('./usePriorityQueue')
const { DEFAULT_RULES } = await import('./priorityQueue')

describe('usePriorityRules', () => {
  it('starts the shared load and returns the saved rules', async () => {
    let seen = null
    function Probe() {
      seen = usePriorityRules()
      return null
    }
    const host = document.createElement('div')
    document.body.appendChild(host)
    await act(async () => createRoot(host).render(<Probe />))
    await act(async () => {})
    expect(tables).toContain('settings')
    expect(seen.quiet_days).toBe(9)
    expect(seen.stuck_days_by_stage).toEqual(DEFAULT_RULES.stuck_days_by_stage)
  })
})
