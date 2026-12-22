// Partner views (Updog specs M4, 04-screens/06-partners.md): Starred, Needs
// attention and Rising, plus each partner's recent leads, funded loans and
// open tasks. No score: every view is a rule you can read off the row.
// Pure: no Supabase here (partners.js loads and saves).

import { agentOnLoan, isScenario } from './partnerQueues'
import { centralToday } from './opportunities'
import { dueDayKey } from './tasks'
import { daysSince, QUIET_DAYS } from './partners'

export const PARTNER_VIEWS = [
  { key: 'starred', label: 'Starred', empty: 'No starred partners yet. Tap the star next to a name to add one.' },
  { key: 'attention', label: 'Needs attention', empty: 'No partners need attention.' },
  { key: 'rising', label: 'Rising', empty: 'No partners are sending more than they did in the 60 days before.' },
]

export const WINDOW_DAYS = 60

const NO_STATS = { leads: 0, leadsBefore: 0, funded: 0, fundedVolume: 0, fundedRecent: 0, fundedBefore: 0, lastLeadOn: null, openTasks: 0, overdueTasks: 0 }

// Milestones that end a loan or come after it: never the day a lead came in.
const NOT_A_START = new Set(['funded', 'post_closed', 'broker_check_received', 'suspended', 'adverse'])

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// The day each loan came in: its application date, else its earliest
// milestone (many Arive exports leave the application date out).
export function leadDates(loans, milestones) {
  const first = new Map()
  for (const m of milestones || []) {
    if (!m.reached_at || NOT_A_START.has(m.milestone_key)) continue
    const day = String(m.reached_at).slice(0, 10)
    if (!first.has(m.loan_id) || day < first.get(m.loan_id)) first.set(m.loan_id, day)
  }
  return new Map((loans || []).map((l) => [l.id, l.application_on || first.get(l.id) || null]))
}

// -> Map(partner id -> stats). A loan is a partner's when loan_parties links
// it to them (any role, referral included) or they're named on it as an agent.
// Windows: the last 60 days including today, and the 60 days before that.
export function partnerStats(partners, { loans = [], parties = [], milestones = [], tasks = [] } = {}, now = new Date()) {
  const today = centralToday(now)
  const from = addDays(today, -(WINDOW_DAYS - 1))
  const before = addDays(from, -WINDOW_DAYS)
  const recent = (d) => !!d && d >= from && d <= today
  const earlier = (d) => !!d && d >= before && d < from

  const real = loans.filter((l) => (l.business_id ?? 'bay') === 'bay' && !isScenario(l))
  const cameIn = leadDates(real, milestones)
  const linked = new Set(parties.filter((x) => x.partner_id).map((x) => `${x.partner_id}|${x.loan_id}`))
  const byContact = new Map()
  for (const t of tasks) {
    if (!t.contact_id || t.is_completed) continue
    byContact.set(t.contact_id, [...(byContact.get(t.contact_id) || []), t])
  }

  return new Map((partners || []).map((p) => {
    const s = { ...NO_STATS }
    for (const l of real) {
      if (!linked.has(`${p.id}|${l.id}`) && !agentOnLoan(p, l)) continue
      const lead = cameIn.get(l.id)
      if (recent(lead)) s.leads += 1
      if (earlier(lead)) s.leadsBefore += 1
      if (lead && (!s.lastLeadOn || lead > s.lastLeadOn)) s.lastLeadOn = lead
      if (l.funded_on) {
        s.funded += 1
        s.fundedVolume += Number(l.amount) || 0
        if (recent(l.funded_on)) s.fundedRecent += 1
        if (earlier(l.funded_on)) s.fundedBefore += 1
      }
    }
    const mine = (p.contact_id && byContact.get(p.contact_id)) || []
    s.openTasks = mine.length
    s.overdueTasks = mine.filter((t) => t.due_at && dueDayKey(t.due_at) < today).length
    return [p.id, s]
  }))
}

const SENDS_LOANS = new Set(['referring', 'top_partner'])

// Why a partner needs attention, or null: an overdue task on anyone, or a
// referring or top partner with no touch in 30 days.
export function attentionReason(p, s = NO_STATS, now = new Date()) {
  if (s.overdueTasks) return s.overdueTasks === 1 ? 'Task overdue' : `${s.overdueTasks} tasks overdue`
  if (!SENDS_LOANS.has(p.partner_stage)) return null
  const d = daysSince(p.last_touch_at, now)
  if (d == null) return 'Never contacted'
  return d >= QUIET_DAYS ? `No touch in ${d} days` : null
}

export const isRising = (s = NO_STATS) => s.leads > s.leadsBefore || s.fundedRecent > s.fundedBefore

export function inView(view, p, s, now = new Date()) {
  if (view === 'starred') return !!p.is_starred
  if (view === 'attention') return !!attentionReason(p, s, now)
  if (view === 'rising') return isRising(s)
  return true
}

export function viewCounts(partners, stats, now = new Date()) {
  return Object.fromEntries(PARTNER_VIEWS.map((v) => [v.key, (partners || []).filter((p) => inView(v.key, p, stats.get(p.id), now)).length]))
}
