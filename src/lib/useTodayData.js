// Everything Today needs, from the same sources Workbench reads: Up Next, the
// dial cadence and theme lists, the Files groups, waiting bot drafts, today's
// past-client picks, snoozes, quiet deals and the per-business numbers. The
// assembly itself is pure (todayData.js); this hook only loads. Owner-only:
// the Today route is the owner's, so owner tables are fine here.
// Replies come from useReplies (spec 2026-12-10 Replies).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBusiness } from '../context/BusinessContext'
import { usePriorityQueue } from './usePriorityQueue'
import { useReplies } from './useReplies'
import { useWorkLane } from './useWorkLane'
import { useDialList } from './useDialList'
import { useLeadRatings } from './useLeadRatings'
import { useForecast } from './useForecastInputs'
import { loadDrafts } from './drafts'
import { loadPicks, centralToday } from './opportunities'
import { loadSnoozes } from './snooze'
import { loadEnrichProgress, enrichLine, enrichPct } from './enrichProgress'
import { fetchTouchesForDay, onTouchesChanged } from './mpgTouches'
import { loadTexts, loadTexting } from './textOutboxData'
import { resolveTexting, expiredLine } from './textOutbox'
import { loadParked, parkedItems } from './leadDetails'
import { localDateKey } from './crmActions'
import { assembleToday, countVisitPlaces } from './todayData'

const countVisits = async () => {
  const { data, error } = await fetchTouchesForDay(localDateKey(new Date()))
  if (error) throw error
  return countVisitPlaces(data)
}

const reasonOf = (r) => (r.status === 'rejected' ? r.reason?.message || String(r.reason || 'Load failed') : null)

export function useTodayData() {
  const { biz } = useBusiness() || { biz: 'all' }
  // Three calls, one fetch: usePriorityQueue reads a shared module store (one
  // load of v_lead_signals, the rules and today's touches, deduped while in
  // flight), so the bay and mpg calls add no network reads. They do add some
  // compute (each builds its own queue) and a minute timer that only checks
  // the store's age. They're here for per-book touchedToday, which the biz
  // view can't give when one book is selected.
  const pq = usePriorityQueue(biz)
  const bay = usePriorityQueue('bay')
  const mpg = usePriorityQueue('mpg')
  const work = useWorkLane()
  const dial = useDialList()
  const ratings = useLeadRatings()
  const forecast = useForecast()
  const replies = useReplies()
  const [extra, setExtra] = useState({ drafts: [], picks: [], snoozes: [], parked: [], texts: [], textsExpired: 0, texting: resolveTexting(null), visits: 0, enrich: null, loaded: false, error: null })

  // Only the latest load sets state, and none after unmount. A source that
  // fails keeps what it had, so a failed reload doesn't empty the queue; error
  // is the latest load's first failure among drafts, picks and snoozes.
  const seq = useRef(0)
  const alive = useRef(true)
  const loadExtra = useCallback(async () => {
    const mine = ++seq.current
    const today = centralToday()
    const [drafts, picks, snoozes, visits, enrich, parked, texts, texting] = await Promise.allSettled([loadDrafts(), loadPicks({ since: today }), loadSnoozes(), countVisits(), loadEnrichProgress(), loadParked(), loadTexts(), loadTexting()])
    if (!alive.current || mine !== seq.current) return
    const ok = (r, keep) => (r.status === 'fulfilled' ? r.value : keep)
    setExtra((st) => ({
      drafts: ok(drafts, st.drafts),
      picks: ok(picks, null)?.filter((p) => p.pick_date === today && p.status === 'pending') ?? st.picks,
      snoozes: ok(snoozes, st.snoozes),
      visits: ok(visits, st.visits),
      parked: parked.status === 'fulfilled' ? parkedItems(parked.value) : st.parked,
      // A failed read shows no texts: it could be the STOP list that failed.
      texts: ok(texts, null)?.waiting || [],
      textsExpired: ok(texts, null)?.expired ?? st.textsExpired,
      texting: ok(texting, st.texting),
      enrich: ok(enrich, st.enrich),
      loaded: true,
      error: reasonOf(drafts) || reasonOf(picks) || reasonOf(snoozes) || reasonOf(parked) || reasonOf(texts) || reasonOf(texting),
    }))
  }, [])

  const now = dial.now || Date.now()
  const loans = forecast.loans
  const built = useMemo(
    () =>
      assembleToday({
        biz,
        now,
        dial: { rows: dial.rows, skips: dial.skips, badNumbers: dial.badNumbers },
        ratings,
        work: { pipeline: work.pipeline, tasks: work.tasks, workItems: work.workItems },
        pq: { queue: pq.queue, signals: pq.signals, rules: pq.rules },
        touched: { bay: bay.touchedToday, mpg: mpg.touchedToday },
        extra,
        loans: loans || [],
        replies,
      }),
    [biz, now, dial.rows, dial.skips, dial.badNumbers, ratings, work.pipeline, work.tasks, work.workItems, pq.queue, pq.signals, pq.rules, bay.touchedToday, mpg.touchedToday, extra, loans, replies],
  )

  const { reload: dialReload } = dial
  const { reload: workReload } = work
  const { refresh: pqRefresh } = pq
  const reload = useCallback(() => {
    dialReload()
    workReload()
    pqRefresh()
    loadExtra()
  }, [dialReload, workReload, pqRefresh, loadExtra])

  // The other sources reload themselves on crm-action:done; a Today change (a
  // snooze, a done) reloads everything.
  useEffect(() => {
    alive.current = true
    loadExtra()
    window.addEventListener('crm-action:done', loadExtra)
    window.addEventListener('today:changed', reload)
    const offTouches = onTouchesChanged(loadExtra)
    return () => {
      alive.current = false
      window.removeEventListener('crm-action:done', loadExtra)
      window.removeEventListener('today:changed', reload)
      offTouches()
    }
  }, [loadExtra, reload])

  const loading = dial.loading || work.loading || pq.loading || forecast.loading || !extra.loaded
  const error = dial.error || work.error || pq.error || null

  return {
    ...built,
    biz,
    now,
    // True until every source has loaded once (Today resolves no batch before).
    loading,
    // The core lists (dial, work lane, Up Next) failed to load.
    error,
    // Drafts, picks or snoozes failed on the latest load (their last good
    // rows are kept). Shown, but doesn't block.
    extraError: extra.error,
    // Safe to resolve batches and save the day's order (useWorkbenchDay).
    ready: !loading && !error,
    snoozes: extra.snoozes,
    texting: extra.texting,
    textsExpired: biz === 'mpg' ? null : expiredLine(extra.textsExpired),
    // Duet's enrichment line and overall progress for the Bot block, or null.
    enrich: extra.enrich ? { line: enrichLine(extra.enrich, now), pct: enrichPct(extra.enrich) } : null,
    rules: pq.rules,
    touchedToday: pq.touchedToday,
    forecast,
    work,
    dial,
    reload,
  }
}
