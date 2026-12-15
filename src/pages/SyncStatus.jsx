import { useEffect, useState, useCallback } from 'react'
import { supabase, isDemoMode } from '../lib/supabase'
import { runSyncFunction } from '../lib/syncRun'
import { summarizeWriteback } from '../lib/crmActions'
import { timeAgo } from '../lib/syncHealth'
import { refreshSyncHealth } from '../lib/useSyncHealth'
import { useNow } from '../lib/useNow'
import PageHeader from '../components/PageHeader'
import { Loading, SkeletonRows } from '../components/ui/Skeleton'

const SOURCE_LABELS = {
  fub: { label: 'FollowUpBoss (Bayway)', biz: 'bay' },
  'fub-webhook': { label: 'FollowUpBoss webhook (Bayway)', biz: 'bay' },
  'fub-activity': { label: 'FollowUpBoss activity (Bayway)', biz: 'bay' },
  'fub-tasks': { label: 'FollowUpBoss tasks (Bayway)', biz: 'bay' },
  zoho: { label: 'Zoho CRM (MPG)', biz: 'mpg' },
  // The message is EMAIL_OFF_MESSAGE in supabase/functions/_shared/zoho-activity.ts.
  'zoho-email': { label: 'Zoho email sync (MPG)', biz: 'mpg', warn: /appears off/i },
  'zoho-tasks': { label: 'Zoho tasks (MPG)', biz: 'mpg' },
  'zoho-activity': { label: 'Zoho activity (MPG)', biz: 'mpg' },
  'outlook-mpg': { label: 'Outlook — MPG', biz: 'mpg' },
  'outlook-bayway': { label: 'Outlook — Bayway', biz: 'bay' },
  'gcal-push': { label: 'Google Calendar push (calls, meetings, follow-ups)', biz: 'bay' },
  'quiet-publish': { label: 'Quiet deals to FUB (for Duet)', biz: 'bay' },
  'briefing-owner': { label: 'Daily briefing (you)', biz: 'bay' },
  'briefing-owner-test': { label: 'Daily briefing (test)', biz: 'bay' },
  'briefing-assistant': { label: 'Daily briefing (Shelby)', biz: 'bay' },
  'briefing-assistant-test': { label: 'Daily briefing (Shelby, test)', biz: 'bay' },
}

// Quick Actions write-back health (crm_actions, last 24 hours).
function WritebackRow({ wb }) {
  const failed = wb.error + wb.partial
  const total = wb.ok + wb.partial + wb.error + wb.refused + wb.pending
  const dotColor = total === 0 ? 'var(--dim)' : failed ? 'var(--neg-ink)' : 'var(--bay)'
  return (
    <div className="mt-4 rounded-card border border-line bg-panel">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <span
          className="h-2 w-2 flex-none rounded-full"
          style={{ background: dotColor, boxShadow: `0 0 0 4px ${dotColor}22` }}
        />
        <div className="min-w-0 flex-1">
          <div className="text-body font-semibold">Write-back (Quick Actions)</div>
          <div className="mt-0.5 text-caption text-muted">
            Last 24h: {wb.ok} ok · {wb.partial} partial · {wb.error} failed
            {wb.refused ? ` · ${wb.refused} refused` : ''}
          </div>
          {wb.latestError && (
            <div className="mt-1 truncate text-caption text-neg-ink/80">
              Latest problem ({timeAgo(wb.latestError.at)}): {wb.latestError.text}
            </div>
          )}
        </div>
        <div className="num text-right text-body text-muted">{wb.lastAt ? timeAgo(wb.lastAt) : 'none yet'}</div>
      </div>
    </div>
  )
}

export default function SyncStatus() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(!isDemoMode)
  const [error, setError] = useState(null)
  const [running, setRunning] = useState(false)
  const [writeback, setWriteback] = useState(null)

  // quiet: the minute refresh, without swapping the table for the skeleton.
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (isDemoMode) return
    if (!quiet) setLoading(true)
    setError(null)
    // Latest row per source: pull recent history and reduce client-side
    // rather than a DISTINCT ON query, so we can also show a short trail.
    const { data, error: err } = await supabase
      .from('sync_log')
      .select('source, ran_at, status, records_upserted, message')
      .order('ran_at', { ascending: false })
      .limit(200)

    if (err) {
      setError(err.message)
      setLoading(false)
      return
    }

    const latestBySource = new Map()
    for (const row of data || []) {
      if (!latestBySource.has(row.source)) latestBySource.set(row.source, row)
    }
    setRows([...latestBySource.values()])

    // Quick Actions write-back: last 24 hours of crm_actions. A failed read
    // (e.g. before migration 0028) just hides the row.
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
    const wb = await supabase
      .from('crm_actions')
      .select('status, results, created_at')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(500)
    setWriteback(wb.error ? null : summarizeWriteback(wb.data))
    setLoading(false)
  }, [])

  // Fetched once, a page left open froze at its first read. Refresh every
  // minute while visible and when the tab comes back; the "ago" text ticks
  // with useNow between reads.
  useNow(60_000)
  useEffect(() => {
    load()
    const onVisible = () => document.visibilityState === 'visible' && load({ quiet: true })
    const id = setInterval(onVisible, 60_000)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const runNow = async () => {
    setRunning(true)
    const failure = await runSyncFunction(supabase, 'fub-sync')
    await load({ quiet: true })
    refreshSyncHealth()
    // After load(), which clears error on its way in.
    if (failure) setError(failure)
    setRunning(false)
  }

  const knownSources = Object.keys(SOURCE_LABELS)
  const bySource = new Map(rows.map((r) => [r.source, r]))

  return (
    <div>
      <PageHeader
        title="Sync Status"
        subtitle="Per-source health for FollowUpBoss, Zoho, and both Outlook calendars. The source rows show what synced in; the Write-back row shows Quick Actions sent to FollowUpBoss and Zoho."
        actions={
          !isDemoMode && (
            <button
              onClick={runNow}
              disabled={running}
              className="rounded-lg border border-line2 px-3 py-1.5 text-caption font-semibold text-muted hover:text-[color:var(--text)] disabled:opacity-50"
            >
              {running ? 'Running…' : 'Run FollowUpBoss sync now'}
            </button>
          )
        }
      />

      {isDemoMode && (
        <div className="mt-6 rounded-card border border-line bg-panel px-6 py-8 text-center text-ui text-muted">
          Demo mode — connect Supabase to see live sync health here.
        </div>
      )}

      {!isDemoMode && error && (
        <div className="mt-4 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-caption text-neg-ink">
          {error}
        </div>
      )}

      {!isDemoMode && !loading && (
        <div className="mt-5 rounded-card border border-line bg-panel">
          {knownSources.map((source, i) => {
            const meta = SOURCE_LABELS[source]
            const row = bySource.get(source)
            const ok = row?.status === 'ok'
            const warn = ok && meta.warn?.test(row?.message || '')
            const dotColor = !row ? 'var(--dim)' : warn ? 'var(--warn-ink)' : ok ? 'var(--bay)' : 'var(--neg-ink)'
            return (
              <div
                key={source}
                className={`flex items-center gap-3 px-4 py-3.5 ${
                  i < knownSources.length - 1 ? 'border-b border-line' : ''
                }`}
              >
                <span
                  className="h-2 w-2 flex-none rounded-full"
                  style={{ background: dotColor, boxShadow: `0 0 0 4px ${dotColor}22` }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-body font-semibold">
                    {meta.label}
                    <span
                      className="rounded-md px-1.5 py-px text-micro font-bold"
                      style={{
                        color: meta.biz === 'mpg' ? 'var(--mpg)' : 'var(--bay)',
                        background: meta.biz === 'mpg' ? 'var(--mpg-soft)' : 'var(--bay-soft)',
                      }}
                    >
                      {meta.biz === 'mpg' ? 'MPG' : 'BAYWAY'}
                    </span>
                  </div>
                  {row?.message && !ok && (
                    <div className="mt-1 truncate text-caption text-neg-ink/80">{row.message}</div>
                  )}
                  {warn && <div className="mt-1 text-caption text-[color:var(--warn-ink)]">{row.message}. Turn on email sync in Zoho to see MPG replies.</div>}
                  {!row && (
                    <div className="mt-1 text-caption text-dim">
                      Not connected yet — see docs/phase2-fub-setup.md
                    </div>
                  )}
                </div>
                {row && (
                  <div className="text-right">
                    <div className="num text-body text-muted">{timeAgo(row.ran_at)}</div>
                    <div className="num text-micro text-dim">{row.records_upserted} synced</div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {!isDemoMode && !loading && writeback && <WritebackRow wb={writeback} />}

      {!isDemoMode && loading && (
        <Loading label="Loading sync history" className="mt-5">
          <SkeletonRows rows={6} />
        </Loading>
      )}
    </div>
  )
}
