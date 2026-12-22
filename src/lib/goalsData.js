// Goals: loading and saving (table from migration 0105). The rules are in goals.js.
import { useEffect, useMemo, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { fetchAll } from './fetchAll'
import { fetchLoans, isMissingTable } from './loansData'
import { goalProgress, metricOf } from './goals'
import { centralDay } from './points'

export const GOALS_CHANGED = 'goals:changed'
const notify = () => window.dispatchEvent(new Event(GOALS_CHANGED))

function plain(error) {
  if (isMissingTable(error)) return new Error('Goals need a database update first (migration 0105).')
  if (error.code === '23505') return new Error('You already have that goal. Edit its target instead.')
  return new Error(error.message)
}

// row: buildGoal()'s { metric, cadence, target }. id: the goal being edited.
export async function saveGoal(row, id = null) {
  if (isDemoMode) throw new Error("Goals can't be saved in demo mode")
  const { error } = id ? await supabase.from('goals').update(row).eq('id', id) : await supabase.from('goals').insert(row)
  if (error) throw plain(error)
  notify()
}

export async function archiveGoal(id) {
  if (isDemoMode) throw new Error("Goals can't be saved in demo mode")
  const { error } = await supabase.from('goals').update({ archived_at: new Date().toISOString() }).eq('id', id)
  if (error) throw plain(error)
  notify()
}

// The goals and, only when one needs them, the loan rows they count.
export async function loadGoals() {
  if (isDemoMode) return { ready: true, goals: [], loans: [], milestones: [] }
  const { data, error } = await supabase.from('goals')
    .select('id, metric, cadence, target, created_at').is('archived_at', null).order('created_at').limit(50)
  if (error) {
    if (isMissingTable(error)) return { ready: false, goals: [], loans: [], milestones: [] }
    throw error
  }
  const goals = data || []
  const needs = new Set(goals.map((g) => metricOf(g.metric)?.source))
  const [loans, milestones] = await Promise.all([
    needs.has('loans') || needs.has('milestones') ? fetchLoans().then((r) => { if (r.error) throw r.error; return r.data }) : [],
    needs.has('milestones') ? fetchAll(() => supabase.from('loan_milestones')
      .select('id, loan_id, milestone_key, reached_at').in('milestone_key', ['credit_pulled', 'preapproved', 'locked']).order('id')) : [],
  ])
  return { ready: true, goals, loans, milestones }
}

// points: usePoints(), whose rows the activity goals count.
// -> { ready, goals (with their progress), loading, error }. ready: the table exists.
export function useGoals(points, { enabled = true } = {}) {
  const [state, setState] = useState({ ready: true, goals: [], loans: [], milestones: [], loading: true, error: null })
  const [bump, setBump] = useState(0)
  useEffect(() => {
    const on = () => setBump((n) => n + 1)
    window.addEventListener(GOALS_CHANGED, on)
    return () => window.removeEventListener(GOALS_CHANGED, on)
  }, [])
  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    loadGoals()
      .then((r) => alive && setState({ ...r, loading: false, error: null }))
      .catch((e) => alive && setState((s) => ({ ...s, loading: false, error: e })))
    return () => {
      alive = false
    }
  }, [bump, enabled])
  const today = centralDay(new Date())
  const goals = useMemo(() => {
    const sources = { activities: points.activities, logs: points.logs, loans: state.loans, milestones: state.milestones }
    return state.goals.map((g) => goalProgress(g, sources, today))
  }, [state, points.activities, points.logs, today])
  return { ready: state.ready, goals, loading: state.loading, error: state.error }
}
