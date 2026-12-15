// Quiet deals (spec 2026-12-10 pipeline quiet limits): days since the last
// human touch past the stage's limit. Pure, no imports, so the app
// (src/lib/quiet.js) and edge functions (quiet-publish) run the same rule.
// Edge functions count Central calendar days (Chandler's day); the app passes
// its own local-day counter as the optional last argument.

// Lost stages. src/lib/pipeline.js reads this list too (LOST_KEYWORDS).
export const LOST_WORDS = [
  'lost',
  'dead',
  'disengaged',
  'withdrawn',
  'denied',
  'junk',
  'unqualified',
  'not qualified',
  // MPG's Closed Non-Compatible.
  'non-compatible',
]
const isLost = (stage) => {
  const s = String(stage || '').toLowerCase()
  return LOST_WORDS.some((k) => s.includes(k))
}
const ms = (iso) => (iso ? new Date(iso).getTime() : NaN)
const later = (a, b) => (!a ? b || null : !b ? a : ms(a) >= ms(b) ? a : b)
const centralKey = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(t))

export function centralDaysBetween(fromIso, now = Date.now()) {
  if (!fromIso || Number.isNaN(ms(fromIso))) return null
  return Math.round((Date.parse(`${centralKey(now)}T00:00:00Z`) - Date.parse(`${centralKey(fromIso)}T00:00:00Z`)) / 86_400_000)
}

// Days before a deal in this stage is quiet; null = never.
export function quietLimitFor(stage, rules) {
  const by = rules?.quiet_days_by_stage || {}
  if (Object.prototype.hasOwnProperty.call(by, stage)) return by[stage]
  // Parked leads (MPG's plain 'Nurture') are never quiet unless a limit is
  // set explicitly, matching stuck_days_by_stage and priorityQueue's isExcluded.
  if (/nurture/i.test(stage || '')) return null
  return rules?.quiet_days ?? null
}

// Latest human touch: logged outbound call / note / appointment or inbound
// call, plus (opt-in) the CRM's own last-activity date. Never last_touch_at.
// Bot notes are type 'bot_note' and never reach last_outbound_at.
export function humanTouchAt(row, rules) {
  const logged = later(row.last_outbound_at || null, row.last_inbound_at || null)
  return rules?.use_crm_last_activity_fallback ? later(logged, row.crm_last_activity_at || null) : logged
}

// The human touch, a stage move, and email either way.
export function lastTouchAt(row, rules) {
  return later(later(humanTouchAt(row, rules), row.stage_since || null), row.last_email_at || null)
}

// { daysSinceTouch, limit, over, text } or null.
export function quietFor(row, rules, now = Date.now(), daysSince = centralDaysBetween) {
  // A funded loan is done, not quiet.
  if (!row || isLost(row.stage) || row.funded_on) return null
  const limit = quietLimitFor(row.stage, rules)
  if (limit == null) return null
  const days = daysSince(lastTouchAt(row, rules) || row.crm_created_at || null, now)
  if (days == null || days <= limit) return null
  return { daysSinceTouch: days, limit, over: days - limit, text: `Quiet ${days}d / limit ${limit}` }
}

// Every quiet deal, most days over first.
export function quietDeals(rows, rules, now = Date.now(), daysSince = centralDaysBetween) {
  const out = []
  for (const r of rows || []) {
    const q = quietFor(r, rules, now, daysSince)
    if (q) out.push({ contactId: r.id, biz: r.business_id, stage: r.stage, daysSinceTouch: q.daysSinceTouch, limit: q.limit, over: q.over })
  }
  return out.sort((a, b) => b.over - a.over)
}
