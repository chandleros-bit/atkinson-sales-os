// Quiet deals: days since the last human touch past the stage's limit
// (spec 2026-12-10 pipeline quiet limits). Pure, no React, no I/O.
// "Stuck" (days in a stage, cardHealth.stuckFor) is a different question and
// stays as it is.
import { calendarDaysSince, humanTouchAt } from './priorityQueue'
import { isLostStage } from './pipeline'

const ms = (iso) => (iso ? new Date(iso).getTime() : NaN)
const later = (a, b) => (!a ? b || null : !b ? a : ms(a) >= ms(b) ? a : b)

// Days before a deal in this stage is quiet; null = never.
export function quietLimitFor(stage, rules) {
  const by = rules?.quiet_days_by_stage || {}
  if (Object.prototype.hasOwnProperty.call(by, stage)) return by[stage]
  // Parked leads (MPG's plain 'Nurture') are never quiet unless a limit is
  // set explicitly, matching stuck_days_by_stage and priorityQueue's isExcluded.
  if (/nurture/i.test(stage || '')) return null
  return rules?.quiet_days ?? null
}

// The latest touch: logged calls / notes / inbound (humanTouchAt), a stage
// move (stage_since) and, once the Replies plan ships, an email either way.
export function lastTouchAt(row, rules) {
  return later(later(humanTouchAt(row, rules), row.stage_since || null), row.last_email_at || null)
}

// { daysSinceTouch, limit, over, text } or null.
export function quietFor(row, rules, now = Date.now()) {
  // A funded loan (Closing's "Funded this month" cards) is done, not quiet.
  if (!row || isLostStage(row.stage) || row.funded_on) return null
  const limit = quietLimitFor(row.stage, rules)
  if (limit == null) return null
  const since = lastTouchAt(row, rules) || row.crm_created_at || null
  const days = calendarDaysSince(since, now)
  if (days == null || days <= limit) return null
  return { daysSinceTouch: days, limit, over: days - limit, text: `Quiet ${days}d / limit ${limit}` }
}

// Every quiet deal, most days over first (Going quiet, the Duet routine).
export function quietDeals(rows, rules, now = Date.now()) {
  const out = []
  for (const r of rows || []) {
    const q = quietFor(r, rules, now)
    if (q) out.push({ contactId: r.id, biz: r.business_id, stage: r.stage, daysSinceTouch: q.daysSinceTouch, limit: q.limit, over: q.over })
  }
  return out.sort((a, b) => b.over - a.over)
}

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
