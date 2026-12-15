// Today's data, assembled (spec 2026-12-10 Today, sections 2, 7 and 8). Pure:
// useTodayData.js loads the sources and hands them here. The calls, files and
// partners lists are built exactly as Workbench builds them (same filters, same
// arguments), so both pages agree on who is due.
import { withRatings } from './leadRatings'
import { buildDialList } from './dialList'
import { buildThemeList, themeForDay } from './dialThemes'
import { buildWorkGroups } from './workbench'
import { workLists, freshLead } from './workLists'
import { hardDates } from './bookFlags'
import { quietDeals } from './quiet'
import { queueItems } from './todayQueue'

const MPG_TARGET = 40

// rules.daily_targets, per business, falling back to daily_cap (Bayway) and
// 40 (MPG) when a saved priority_rules has no or a partial daily_targets.
export function dailyTargets(rules) {
  const t = rules?.daily_targets || {}
  return { bay: t.bay ?? rules?.daily_cap ?? 15, mpg: t.mpg ?? MPG_TARGET }
}

// biz: 'all' | 'bay' | 'mpg'.
// dial: useDialList() { rows, skips, badNumbers }. ratings: useLeadRatings().
// work: useWorkLane() { pipeline, tasks, workItems }. pq: usePriorityQueue(biz)
// { queue, signals, rules }. touched: { bay, mpg } touchedToday per business.
// extra: { drafts (waiting), picks (today's pending), visits (MPG walk-ins
// today) }. loans: useForecast().loans.
export function assembleToday({ biz = 'all', now = Date.now(), dial = {}, ratings, work = {}, pq = {}, touched = {}, extra = {}, loans = [] } = {}) {
  const inBook = (book) => biz === 'all' || book === biz
  const skips = dial.skips || new Set()
  const rules = pq.rules || {}

  const dialDue = buildDialList(withRatings(dial.rows || [], ratings || new Map()), { now, skips, inBook })
  const theme = buildThemeList(dial.rows || [], { now, skips, inBook })
  const groups = buildWorkGroups({ pipeline: work.pipeline || [], mpgTasks: work.tasks || [], workItems: work.workItems || [], rules, now })
    .filter((g) => g.book == null || inBook(g.book))
    .map((g) => ({ ...g, items: g.items.filter((it) => inBook(it.book)) }))
  // A call snoozed with Not today (or a flagged bad number) leaves Up Next too.
  const queue = (pq.queue || []).filter((r) => !skips.has(r.id) && inBook(r.business_id))
  const lists = workLists({ dial: dialDue, groups, theme, queue, now })

  const signals = pq.signals || []
  const byId = new Map(signals.map((r) => [r.id, r]))
  const quiet = quietDeals(signals, rules, now)
    .filter((q) => inBook(q.biz))
    .map((q) => ({ ...q, name: byId.get(q.contactId)?.name ?? null, phone: byId.get(q.contactId)?.phone ?? null }))

  // A draft with no business shows on every view (like a group with no book).
  const drafts = (extra.drafts || []).filter((d) => d.business_id == null || inBook(d.business_id))
  const picks = inBook('bay') ? extra.picks || [] : []
  const items = queueItems({ lists, queue, drafts, replies: [], picks, quiet, badNumbers: dial.badNumbers || new Set(), now })

  const targets = dailyTargets(rules)
  return {
    items,
    lists,
    groups,
    quiet,
    drafts,
    dialDue,
    theme,
    lead: freshLead(dialDue, now),
    hard: biz === 'mpg' ? [] : hardDates(loans || [], now),
    loansById: new Map((loans || []).map((l) => [l.id, l])),
    numbers: {
      bay: { done: touched.bay || 0, target: targets.bay },
      mpg: { done: (touched.mpg || 0) + (extra.visits || 0), target: targets.mpg },
    },
    themeLabel: themeForDay(new Date(now).getDay())?.label || null,
  }
}
