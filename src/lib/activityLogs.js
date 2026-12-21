// Log activity and the points data (Updog specs Release 1 #8). Saves to
// activity_logs (migration 0098); loads the source rows points.js scores.
// Turned off by settings.updog_m2_points = false.
import { useEffect, useMemo, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'
import { isMissingTable } from './loansData'
import { LOG_KINDS, PLATFORMS, WORKOUT_POINTS, dailyPoints } from './points'

const KIND = new Map(LOG_KINDS.map((k) => [k.key, k]))
export const POINTS_CHANGED = 'points:changed'
export const notifyPointsChanged = () => window.dispatchEvent(new Event(POINTS_CHANGED))

// form { kind, contact, occurredAt (Date), platform, workoutType, durationBand, note }
// -> the activity_logs row. Throws a plain-words message when something is missing.
export function buildLog(form) {
  const k = KIND.get(form.kind)
  if (!k) throw new Error('Pick what you did')
  if (k.contact && !form.contact?.id) throw new Error('Pick who it was with')
  const at = form.occurredAt instanceof Date ? form.occurredAt : new Date(form.occurredAt)
  if (Number.isNaN(at.getTime())) throw new Error('Pick when it happened')
  if (at.getTime() > Date.now() + 5 * 60_000) throw new Error("It can't be in the future")
  const row = {
    kind: k.key,
    business_id: 'bay',
    contact_id: k.contact || form.kind === 'event_self_hosted' ? form.contact?.id ?? null : null,
    occurred_at: at.toISOString(),
    note: String(form.note ?? '').trim().slice(0, 500) || null,
    platform: null,
    workout_type: null,
    duration_band: null,
  }
  if (k.key === 'social_post') {
    if (!PLATFORMS.includes(form.platform)) throw new Error('Pick the platform')
    row.platform = form.platform
  }
  if (k.key === 'workout') {
    if (!WORKOUT_POINTS[form.durationBand]) throw new Error('Pick how long (30 minutes or more)')
    row.workout_type = String(form.workoutType ?? '').trim() || 'other'
    row.duration_band = Number(form.durationBand)
  }
  return row
}

export async function saveActivityLog(row) {
  const { error } = await supabase.from('activity_logs').insert(row)
  if (error) throw error
  notifyPointsChanged()
}

async function pointsFlagOn() {
  const { data } = await supabase.from('settings').select('value').eq('key', 'updog_m2_points').maybeSingle()
  return data?.value !== false
}

// The scored sources since `since` (ISO). -> { on, activities, logs }.
export async function loadPointSources(since) {
  if (isDemoMode) return { on: true, activities: [], logs: [] }
  if (!(await pointsFlagOn())) return { on: false, activities: [], logs: [] }
  const [acts, logs] = await Promise.all([
    fetchAllSettled(() => supabase.from('activities')
      .select('id, business_id, type, direction, occurred_at, notes, outcome:raw->>outcome')
      .eq('business_id', 'bay').in('type', ['call', 'text']).gte('occurred_at', since).order('id')),
    fetchAllSettled(() => supabase.from('activity_logs')
      .select('id, business_id, kind, duration_band, occurred_at')
      .gte('occurred_at', since).order('id')),
  ])
  if (acts.error) throw acts.error
  if (logs.error && !isMissingTable(logs.error)) throw logs.error
  return { on: true, activities: acts.data || [], logs: logs.data || [] }
}

const DAYS_BACK = 400

// -> { on, days (Map), loading, error }. Reloads after a log or a logged call.
export function usePoints() {
  const [state, setState] = useState({ on: false, activities: [], logs: [], loading: !isDemoMode, error: null })
  const [bump, setBump] = useState(0)
  useEffect(() => {
    const on = () => setBump((n) => n + 1)
    window.addEventListener(POINTS_CHANGED, on)
    window.addEventListener('crm-action:done', on)
    return () => {
      window.removeEventListener(POINTS_CHANGED, on)
      window.removeEventListener('crm-action:done', on)
    }
  }, [])
  useEffect(() => {
    let alive = true
    const since = new Date(Date.now() - DAYS_BACK * 86_400_000).toISOString()
    loadPointSources(since)
      .then((r) => alive && setState({ ...r, loading: false, error: null }))
      .catch((e) => alive && setState((s) => ({ ...s, loading: false, error: e })))
    return () => {
      alive = false
    }
  }, [bump])
  const days = useMemo(() => dailyPoints(state), [state])
  return { on: state.on, days, loading: state.loading, error: state.error }
}

// Is Log activity offered? (the flag, read once per session)
let flagPromise = null
export function usePointsFlag() {
  const [on, setOn] = useState(isDemoMode)
  useEffect(() => {
    if (isDemoMode) return undefined
    let alive = true
    flagPromise ??= pointsFlagOn().catch(() => false)
    flagPromise.then((v) => alive && setOn(v))
    return () => {
      alive = false
    }
  }, [])
  return on
}
