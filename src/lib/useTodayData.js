// Everything Today needs, from the same sources Workbench reads: Up Next, the
// dial cadence and theme lists, the Files groups, waiting bot drafts, today's
// past-client picks, snoozes, quiet deals and the per-business numbers. The
// assembly itself is pure (todayData.js); this hook only loads. Owner-only:
// the Today route is the owner's, so owner tables are fine here.
// The Replies plan adds its replies here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBusiness } from '../context/BusinessContext'
import { usePriorityQueue } from './usePriorityQueue'
import { useWorkLane } from './useWorkLane'
import { useDialList } from './useDialList'
import { useLeadRatings } from './useLeadRatings'
import { useForecast } from './useForecastInputs'
import { loadDrafts } from './drafts'
import { loadPicks, centralToday } from './opportunities'
import { loadSnoozes } from './snooze'
import { fetchTouchesForDay, onTouchesChanged } from './mpgTouches'
import { localDateKey } from './crmActions'
import { assembleToday } from './todayData'

const countVisits = async () => {
  const { data, error } = await fetchTouchesForDay(localDateKey(new Date()))
  if (error) throw error
  return data?.length || 0
}

export function useTodayData() {
  const { biz } = useBusiness() || { biz: 'all' }
  // usePriorityQueue shares one store (one fetch of v_lead_signals, rules and
  // today's touches): the bay and mpg calls add no reads, only their per-book
  // touchedToday, which the biz view can't give when one book is selected.
  const pq = usePriorityQueue(biz)
  const bay = usePriorityQueue('bay')
  const mpg = usePriorityQueue('mpg')
  const work = useWorkLane()
  const dial = useDialList()
  const ratings = useLeadRatings()
  const forecast = useForecast()
  const [extra, setExtra] = useState({ drafts: [], picks: [], snoozes: [], visits: 0, loaded: false })

  // Only the latest load sets state, and none after unmount. A source that
  // fails keeps what it had, so a failed reload doesn't empty the queue.
  const seq = useRef(0)
  const alive = useRef(true)
  const loadExtra = useCallback(async () => {
    const mine = ++seq.current
    const today = centralToday()
    const [drafts, picks, snoozes, visits] = await Promise.allSettled([loadDrafts(), loadPicks({ since: today }), loadSnoozes(), countVisits()])
    if (!alive.current || mine !== seq.current) return
    const ok = (r, keep) => (r.status === 'fulfilled' ? r.value : keep)
    setExtra((st) => ({
      drafts: ok(drafts, st.drafts),
      picks: ok(picks, null)?.filter((p) => p.pick_date === today && p.status === 'pending') ?? st.picks,
      snoozes: ok(snoozes, st.snoozes),
      visits: ok(visits, st.visits),
      loaded: true,
    }))
  }, [])

  useEffect(() => {
    alive.current = true
    loadExtra()
    window.addEventListener('crm-action:done', loadExtra)
    window.addEventListener('today:changed', loadExtra)
    const offTouches = onTouchesChanged(loadExtra)
    return () => {
      alive.current = false
      window.removeEventListener('crm-action:done', loadExtra)
      window.removeEventListener('today:changed', loadExtra)
      offTouches()
    }
  }, [loadExtra])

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
      }),
    [biz, now, dial.rows, dial.skips, dial.badNumbers, ratings, work.pipeline, work.tasks, work.workItems, pq.queue, pq.signals, pq.rules, bay.touchedToday, mpg.touchedToday, extra, loans],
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

  return {
    ...built,
    biz,
    now,
    // True until every source has loaded once (Today resolves no batch before).
    loading: dial.loading || work.loading || pq.loading || forecast.loading || !extra.loaded,
    error: dial.error || work.error || pq.error || null,
    snoozes: extra.snoozes,
    rules: pq.rules,
    touchedToday: pq.touchedToday,
    forecast,
    work,
    dial,
    reload,
  }
}
