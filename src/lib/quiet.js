// Quiet deals: the rule lives in supabase/functions/_shared/quiet-core.ts so
// the quiet-publish edge function runs the same code (spec 2026-12-10 Duet).
// The app counts the rep's local calendar days (calendarDaysSince); the edge
// function counts Central days. "Stuck" (days in a stage, cardHealth.stuckFor)
// is a different question and stays as it is.
import * as core from '../../supabase/functions/_shared/quiet-core.ts'
import { calendarDaysSince } from './priorityQueue'

export const quietLimitFor = core.quietLimitFor
export const lastTouchAt = core.lastTouchAt
export const quietFor = (row, rules, now = Date.now()) => core.quietFor(row, rules, now, calendarDaysSince)
export const quietDeals = (rows, rules, now = Date.now()) => core.quietDeals(rows, rules, now, calendarDaysSince)

// Board rows (v_active_pipeline, v_mpg_contacts) don't carry the touch
// columns. Merge them in by contact id from v_contact_touches (migration 0085,
// src/lib/touches.js), which has them for every contact. v_lead_signals has
// them too but filters leads out (snoozed, nurture, partners, ...).
const TOUCH_KEYS = ['last_outbound_at', 'last_inbound_at', 'crm_last_activity_at', 'last_email_at']
export function withSignals(rows, signals) {
  const byId = new Map((signals || []).map((s) => [s.id, s]))
  return (rows || []).map((r) => {
    const s = byId.get(r.id)
    if (!s) return r
    const add = {}
    for (const k of TOUCH_KEYS) if (s[k] !== undefined) add[k] = s[k]
    return { ...r, ...add }
  })
}
