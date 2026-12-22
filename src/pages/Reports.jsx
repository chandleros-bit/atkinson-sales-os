import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase, isDemoMode } from '../lib/supabase'
import { fetchAllSettled } from '../lib/fetchAll'
import { useBusiness } from '../context/BusinessContext'
import {
  metricsForTab, targetsFor, resolveTargetsByBiz, mergeTargetEdits, appliesTo, formatValue, buildTabModel,
  weekStart, monthWindow, rollupMetrics, dailySeries,
  deriveStageCounts, periodDateFor,
  sprintRows, sprintWindow, MPG_SPRINT, callsByDay, callsSince,
  ariveValues, ariveNotes, revenueValues,
} from '../lib/reports'
import { refreshForecastInputs } from '../lib/useForecastInputs'
import { fetchLoanBundle } from '../lib/loansData'
import { loanStats, DEFAULT_RATES } from '../lib/loans'
import { prevMonthWindow } from '../lib/overviewDash'
import PageHeader from '../components/PageHeader'
import EffortTab from '../components/EffortTab'
import DailyTracker from '../components/DailyTracker'
import { friendlyError } from '../lib/friendlyError'
import PartnerFunnelCard from '../components/PartnerFunnelCard'
import Modal from '../components/ui/Modal'
import Button from '../components/ui/Button'

const TABS = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'revenue', label: 'Revenue' },
  { key: 'sprint', label: 'Sprint' },
  { key: 'effort', label: 'Effort' },
  { key: 'tracker', label: 'Daily tracker', biz: 'mpg' },
]

// These tabs bring their own data; the scoreboard cards and targets aren't theirs.
const OWN_TABS = { effort: EffortTab, tracker: DailyTracker }
// Home's goals link straight to a tab: /reports?tab=effort.
const linkedTab = () => new URLSearchParams(window.location.search).get('tab') || 'daily'

// Status lives in the bar and a word, not the number: a big orange figure
// read as an alarm, and green is Bayway's brand color, not "good".
const PACE_STYLE = {
  on: { word: 'On pace', ink: 'var(--pos-ink)', bar: 'var(--pos-ink)' },
  behind: { word: 'Behind', ink: 'var(--warn-ink)', bar: 'var(--warn-ink)' },
  none: { word: null, ink: 'var(--muted)', bar: 'var(--line2)' },
}

function todayKey() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function MetricCard({ card }) {
  const s = PACE_STYLE[card.pace]
  return (
    <div className="rounded-card border border-line bg-panel p-4">
      <div className="flex items-baseline justify-between">
        <div className="num text-title font-bold leading-none tracking-tight" style={{ color: card.valueText === '—' ? 'var(--muted)' : 'var(--text)' }}>
          {card.valueText}
        </div>
        <div className="num text-caption text-dim">/ {card.targetText}</div>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 text-caption text-muted">
        <span className="min-w-0 truncate">{card.label}</span>
        {card.source !== 'live' && (
          <span
            className="rounded-md px-1 py-px text-micro font-semibold tracking-wide"
            style={{ background: 'var(--hover)', color: 'var(--dim)' }}
          >
            {card.source === 'manual' ? 'MANUAL' : 'SNAPSHOT'}
          </span>
        )}
        {s.word && (
          <span className="ml-auto flex-none text-caption font-semibold" style={{ color: s.ink }}>
            {s.word}
          </span>
        )}
      </div>
      {card.note && <div className="mt-1 text-micro text-dim">{card.note}</div>}
      <div className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--line)' }}>
        <div className="h-full rounded-full" style={{ width: `${card.pct}%`, background: s.bar }} />
      </div>
    </div>
  )
}

function CardGrid({ cards }) {
  if (cards.length === 0) {
    return <p className="mt-6 text-ui text-muted">No metrics for this view.</p>
  }
  return (
    <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((c) => <MetricCard key={c.key} card={c} />)}
    </div>
  )
}

const PERIOD_LABEL = {
  daily: 'today',
  weekly: 'this week',
  monthly: 'this month',
  revenue: 'this month',
  sprint: 'today’s sprint progress',
}

function LogMetrics({ tab, biz, values, syncedCalls, onSave, saving }) {
  const metrics = metricsForTab(tab, biz).filter((m) => m.source === 'manual')
  const [draft, setDraft] = useState({})
  if (metrics.length === 0) return null
  if (biz === 'all') {
    return (
      <div className="mt-6 rounded-card border border-line bg-panel p-4 text-ui text-muted">
        Pick <b className="text-[color:var(--text)]">MPG</b> or <b className="text-[color:var(--text)]">Bayway</b> in the switch at the top to log {PERIOD_LABEL[tab]}’s numbers.
      </div>
    )
  }
  return (
    <div className="mt-6 rounded-card border border-line bg-panel p-4">
      <div className="mb-3 text-ui font-semibold">Log {PERIOD_LABEL[tab]}</div>
      {tab === 'sprint' && (
        <div className="mb-3 rounded-md border border-line bg-panel2 px-3 py-2 text-caption text-muted">
          Enter the increments completed today. The Sprint tab sums MPG progress across {MPG_SPRINT.label}.
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {metrics.map((m) => (
          <label key={m.key} className="text-caption text-muted">
            {m.label}
            <input
              type="number"
              min="0"
              defaultValue={values[m.key] ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, [m.key]: e.target.value }))}
              className="mt-1 w-full rounded-md border border-line2 bg-panel2 px-2 py-1.5 text-ui text-[color:var(--text)]"
            />
            {m.key === 'calls' && (
              <span className="mt-1 block text-micro text-dim">
                Auto: {syncedCalls} outbound calls synced today — add any made outside the CRM
              </span>
            )}
          </label>
        ))}
      </div>
      <button
        disabled={saving}
        onClick={() => onSave(draft)}
        className="mt-3 rounded-md bg-[color:var(--text)] px-3 py-1.5 text-body font-semibold text-white disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  )
}

function TrendStrip({ series }) {
  const max = Math.max(1, ...series)
  const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
  const start = new Date(); start.setDate(start.getDate() - 6)
  return (
    <div className="mt-6 rounded-card border border-line bg-panel p-4">
      <div className="mb-3 text-caption font-semibold text-muted">Calls · last 7 days</div>
      <div className="flex items-end gap-2" style={{ height: 64 }}>
        {series.map((v, i) => {
          const d = new Date(start); d.setDate(start.getDate() + i)
          return (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div className="flex w-full flex-1 items-end">
                <div className="w-full rounded-mark" style={{ height: `${(v / max) * 100}%`, minHeight: 2, background: 'var(--bay)' }} />
              </div>
              <span className="num text-micro text-dim">{DOW[d.getDay()]}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const BIZ_LABEL = { bay: 'Bayway', mpg: 'MPG' }

// One column per business in view. A metric a business doesn't carry shows
// "—" in that column. On the All view, shared metrics also show the combined
// total the scoreboard uses.
export function EditTargets({ tab, biz, savedTargets, onClose, onSave, saving }) {
  const cols = biz === 'all' ? ['bay', 'mpg'] : [biz]
  const metrics = metricsForTab(tab, biz)
  const byBiz = resolveTargetsByBiz(savedTargets)
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(cols.map((b) => [b, Object.fromEntries(
      metrics.filter((m) => appliesTo(m.key, b)).map((m) => [m.key, byBiz[b][m.key] ?? '']),
    )])),
  )
  const set = (b, key, v) => setDraft((d) => ({ ...d, [b]: { ...d[b], [key]: v } }))
  const showTotal = cols.length > 1
  const total = (key) => cols.reduce((a, b) => a + (Number(draft[b]?.[key]) || 0), 0)
  return (
    <Modal variant="dialog" label={`Edit targets — ${tab}`} onClose={onClose} dismissible={!saving} width="lg">
        <div className="mb-1 text-ui font-semibold">Edit targets — {tab}</div>
        <div className="mb-3 text-caption text-muted">
          {showTotal ? 'Set each business on its own. Shared metrics add up to the All view.' : `${BIZ_LABEL[biz]} targets only.`}
        </div>
        <div className="max-h-[55vh] overflow-y-auto pr-1">
          <table className="w-full text-caption">
            <thead>
              <tr className="text-left text-muted">
                <th className="pb-2 font-medium">Metric</th>
                {cols.map((b) => (
                  <th key={b} className="pb-2 font-medium" style={{ color: `var(--${b})` }}>{BIZ_LABEL[b]}</th>
                ))}
                {showTotal && <th className="pb-2 text-right font-medium">All</th>}
              </tr>
            </thead>
            <tbody>
              {metrics.map((m) => (
                <tr key={m.key}>
                  <td className="py-1 pr-3 text-muted">{m.label}</td>
                  {cols.map((b) => (
                    <td key={b} className="py-1 pr-2">
                      {appliesTo(m.key, b) ? (
                        <input
                          type="number" min="0"
                          aria-label={`${BIZ_LABEL[b]} ${m.label}`}
                          value={draft[b][m.key]}
                          onChange={(e) => set(b, m.key, e.target.value)}
                          className="w-28 rounded-md border border-line2 bg-panel px-2 py-1 text-ui text-[color:var(--text)]"
                        />
                      ) : (
                        <span className="text-dim">—</span>
                      )}
                    </td>
                  ))}
                  {showTotal && (
                    <td className="num py-1 text-right text-muted">
                      {m.biz === 'both' ? formatValue(total(m.key), m.unit) : ''}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button size="sm" disabled={saving} onClick={() => onSave(draft)}>
            {saving ? 'Saving…' : 'Save targets'}
          </Button>
        </div>
    </Modal>
  )
}

export default function Reports() {
  const { biz } = useBusiness()
  const [tab, setTab] = useState(linkedTab)
  const [data, setData] = useState(() => (isDemoMode ? demoReportsData() : null))
  const [loading, setLoading] = useState(!isDemoMode)
  const [error, setError] = useState(null)

  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const tabs = TABS.filter((t) => !t.biz || t.biz === biz)
  // Leaving the MPG view while on its tracker falls back to Daily.
  const activeTab = tabs.some((t) => t.key === tab) ? tab : 'daily'

  const load = useCallback(async () => {
    if (isDemoMode) {
      setData(demoReportsData())
      return
    }
    setLoading(true)
    setError(null)
    try {
      const wk = weekStart()
      const { from } = monthWindow()
      const sevenAgo = (() => {
        const d = new Date(); d.setDate(d.getDate() - 6)
        const pad = (n) => String(n).padStart(2, '0')
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      })()
      const earliestStartIso = (() => {
        const sevenAgoMidnight = new Date(); sevenAgoMidnight.setHours(0, 0, 0, 0); sevenAgoMidnight.setDate(sevenAgoMidnight.getDate() - 6)
        const wkStart = new Date(`${wk}T00:00:00`)
        const moStart = new Date(`${from}T00:00:00`)
        return new Date(Math.min(sevenAgoMidnight.getTime(), wkStart.getTime(), moStart.getTime())).toISOString()
      })()
      const sprint = sprintWindow()
      const [active, bayContacts, mpgContacts, week, month, sprintMetrics, series, settings, callRows, loanBundle] = await Promise.all([
        fetchAllSettled(() => supabase.from('v_active_pipeline').select('stage, business_id').eq('business_id', 'bay').order('id')),
        supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('business_id', 'bay'),
        supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('business_id', 'mpg'),
        supabase.from('metrics_daily').select('business_id, metric_key, value').gte('date', wk),
        supabase.from('metrics_daily').select('business_id, metric_key, value').gte('date', from),
        // The sprint window is ~90 days: page it.
        fetchAllSettled(() => supabase.from('metrics_daily').select('date, business_id, metric_key, value').gte('date', sprint.from).lt('date', sprint.to).order('id')),
        supabase.from('metrics_daily').select('date, business_id, metric_key, value').gte('date', sevenAgo),
        supabase.from('settings').select('value').eq('key', 'metric_targets').maybeSingle(),
        // Up to 31 days of outbound calls across both books can pass 1,000.
        fetchAllSettled(() => supabase.from('activities')
          .select('occurred_at, business_id')
          .eq('type', 'call').eq('direction', 'outbound').gte('occurred_at', earliestStartIso)
          .order('id')),
        fetchLoanBundle(),
      ])
      const err = active.error || bayContacts.error || mpgContacts.error || week.error ||
        month.error || sprintMetrics.error || series.error || settings.error || callRows.error
      if (err) { setError(err.message); return }
      // Loans are not fatal: the rest of the scoreboard still renders, with the
      // Arive cards reading "no Arive import yet".
      if (loanBundle.error) console.warn('Reports: loans failed to load', loanBundle.error)
      setData({
        activeRows: active.data || [],
        bayContacts: bayContacts.count || 0,
        mpgContacts: mpgContacts.count || 0,
        week: week.data || [],
        month: month.data || [],
        sprint: sprintMetrics.data || [],
        series: series.data || [],
        savedTargets: settings.data?.value || {},
        callRows: callRows.data || [],
        loans: loanBundle.data?.loans || [],
        loanRates: loanBundle.data?.rates || DEFAULT_RATES,
        lastLoanImport: loanBundle.data?.lastImport || null,
      })
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function saveMetrics(draft) {
    const entries = Object.entries(draft).filter(([, v]) => v !== '' && v != null)
    if (entries.length === 0 || biz === 'all' || isDemoMode) return
    setSaving(true)
    const date = periodDateFor(activeTab)
    const rows = entries.map(([metric_key, v]) => ({
      business_id: biz, date, metric_key, value: Number(v),
    }))
    const { error: upErr } = await supabase
      .from('metrics_daily')
      .upsert(rows, { onConflict: 'business_id,date,metric_key' })
    setSaving(false)
    if (upErr) { setError(upErr.message); return }
    refreshForecastInputs().catch(() => {})
    await load()
  }

  async function saveTargets(edits) {
    setSaving(true)
    const value = mergeTargetEdits(data.savedTargets, edits)
    const { error: upErr } = await supabase
      .from('settings')
      .upsert({ key: 'metric_targets', value }, { onConflict: 'key' })
    setSaving(false)
    if (upErr) { setError(upErr.message); return }
    refreshForecastInputs().catch(() => {})
    setEditing(false)
    await load()
  }

  const cards = useMemo(() => {
    if (!data || OWN_TABS[activeTab]) return []
    const values = computeValues(activeTab, biz, data)
    return buildTabModel(metricsForTab(activeTab, biz), values, targetsFor(data.savedTargets, biz), ariveNotes({ loans: data.loans, lastImport: data.lastLoanImport, biz }))
  }, [activeTab, biz, data])

  const OwnTab = OWN_TABS[activeTab]
  // On a phone the tabs are wider than the screen: keep the open one in view.
  const strip = useRef(null)
  useEffect(() => {
    const open = strip.current?.querySelector('[aria-selected="true"]')
    if (open) strip.current.scrollLeft = open.offsetLeft - strip.current.offsetLeft - (strip.current.clientWidth - open.offsetWidth) / 2
  }, [activeTab])

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Your scoreboard against the Atkinson KPI targets. Live where data is wired; manual otherwise."
      />

      <div className="mt-5 flex items-end justify-between border-b border-line">
        <div ref={strip} role="tablist" className="-mb-px flex min-w-0 gap-1 overflow-x-auto overflow-y-hidden pb-px" style={{ scrollbarWidth: 'none' }}>
          {tabs.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={activeTab === t.key}
              onClick={() => setTab(t.key)}
              className={`-mb-px whitespace-nowrap border-b-2 px-2.5 py-2 sm:px-3 text-body ${
                activeTab === t.key ? 'border-[color:var(--text)] font-semibold text-[color:var(--text)]' : 'border-transparent text-muted hover:text-[color:var(--text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {!isDemoMode && !OwnTab && (
          <button
            onClick={() => setEditing(true)}
            className="mb-1.5 rounded-md border border-line2 px-2.5 py-1 text-caption text-muted hover:text-[color:var(--text)]"
          >
            Edit targets
          </button>
        )}
      </div>

      {OwnTab ? (
        <OwnTab />
      ) : (
      <>
      {error && (
        <div className="mt-4 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-caption text-neg-ink">
          {error}
        </div>
      )}
      {loading && <div className="mt-6 text-ui text-muted">Loading scoreboard…</div>}
      {!loading && !error && <CardGrid cards={cards} />}
      {!loading && !error && !isDemoMode && biz !== 'mpg' && (activeTab === 'weekly' || activeTab === 'monthly') && <PartnerFunnelCard />}
      {!loading && !error && data && activeTab === 'daily' && (() => {
        const manualSeries = dailySeries(
          biz === 'all' ? data.series : data.series.filter((r) => r.business_id === biz),
          'calls', todayKey(), 7,
        )
        const syncedRows = biz === 'all' ? data.callRows : data.callRows.filter((r) => r.business_id === biz)
        const byDay = callsByDay(syncedRows)
        const start = new Date(); start.setDate(start.getDate() - 6)
        const pad = (n) => String(n).padStart(2, '0')
        const combined = manualSeries.map((v, i) => {
          const d = new Date(start); d.setDate(start.getDate() + i)
          const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
          return v + (byDay[key] || 0)
        })
        return <TrendStrip series={combined} />
      })()}
      {!loading && !error && data && (
        <LogMetrics
          key={`${activeTab}-${biz}`}
          tab={activeTab}
          biz={biz}
          values={computeValues(activeTab, biz, data)}
          syncedCalls={(() => {
            const rows = biz === 'all' ? data.callRows : data.callRows.filter((r) => r.business_id === biz)
            return callsByDay(rows)[todayKey()] || 0
          })()}
          onSave={saveMetrics}
          saving={saving}
        />
      )}
      </>
      )}
      {editing && data && (
        <EditTargets
          tab={activeTab}
          biz={biz}
          savedTargets={data.savedTargets}
          onClose={() => setEditing(false)}
          onSave={saveTargets}
          saving={saving}
        />
      )}
    </div>
  )
}

function demoReportsData() {
  const today = todayKey()
  const monthFirst = today.slice(0, 8) + '01'
  const sprintDemo = [
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_outbound_attempts', value: 210 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_live_conversations', value: 42 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_completed_applications', value: 8 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_qualified_preapprovals', value: 5 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_contracts_refis', value: 2 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_funded_loans', value: 1 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_referral_touches', value: 38 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_pipeline_under_contract', value: 1 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_pipeline_preapproved', value: 3 },
    { date: MPG_SPRINT.from, business_id: 'bay', metric_key: 'bay_pipeline_waiting_docs', value: 8 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_targeted_contacts', value: 120 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_owner_conversations', value: 32 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_discovery_meetings', value: 9 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_statements_received', value: 7 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_statements_analyzed', value: 6 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_proposals_sent', value: 4 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_merchants_signed', value: 2 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_merchants_activated', value: 1 },
    { date: MPG_SPRINT.from, business_id: 'mpg', metric_key: 'mpg_qualified_future_pipeline', value: 5 },
  ]
  const month = [
    { date: monthFirst, business_id: 'bay', metric_key: 'realtor_meetings', value: 3 },
    { date: monthFirst, business_id: 'mpg', metric_key: 'businesses_contacted', value: 120 },
    { date: monthFirst, business_id: 'mpg', metric_key: 'owner_conversations', value: 32 },
    { date: monthFirst, business_id: 'mpg', metric_key: 'merchant_proposals_delivered', value: 4 },
    { date: monthFirst, business_id: 'mpg', metric_key: 'new_merchant_accounts', value: 2 },
    { date: monthFirst, business_id: 'mpg', metric_key: 'new_residual', value: 640 },
    { date: monthFirst, business_id: 'mpg', metric_key: 'rev_active_merchants', value: 2 },
    { date: monthFirst, business_id: 'mpg', metric_key: 'rev_monthly_residual', value: 640 },
    { date: monthFirst, business_id: 'mpg', metric_key: 'rev_processing_volume', value: 86000 },
  ]
  const series = [
    { date: today, business_id: 'bay', metric_key: 'calls', value: 24 },
    { date: today, business_id: 'bay', metric_key: 'live_conversations', value: 5 },
    { date: today, business_id: 'bay', metric_key: 'followups', value: 8 },
    { date: today, business_id: 'mpg', metric_key: 'calls', value: 18 },
    { date: today, business_id: 'mpg', metric_key: 'live_conversations', value: 4 },
    { date: today, business_id: 'mpg', metric_key: 'followups', value: 6 },
    { date: today, business_id: 'mpg', metric_key: 'new_contacts', value: 3 },
  ]
  return {
    activeRows: [
      { stage: 'Application Received', business_id: 'bay' },
      { stage: 'Application/Estimate Sent', business_id: 'bay' },
      { stage: 'Application/Estimate Sent', business_id: 'bay' },
    ],
    bayContacts: 826,
    mpgContacts: 42,
    week: [
      { business_id: 'bay', metric_key: 'realtor_convos', value: 18 },
      { business_id: 'mpg', metric_key: 'bizowner_convos', value: 32 },
      { business_id: 'mpg', metric_key: 'merchant_proposals', value: 4 },
    ],
    month,
    sprint: sprintDemo,
    series: [...series, ...month, ...sprintDemo],
    savedTargets: {},
    callRows: [
      { occurred_at: new Date().toISOString(), business_id: 'bay' },
      { occurred_at: new Date().toISOString(), business_id: 'bay' },
      { occurred_at: new Date().toISOString(), business_id: 'mpg' },
    ],
    loans: [],
    loanRates: DEFAULT_RATES,
    lastLoanImport: null,
  }
}

// Arive numbers for the switched metrics on this view; every key null before
// the first import and on the MPG view.
function ariveFor(data, biz) {
  const stats = loanStats(data.loans, data.loanRates, { month: monthWindow(), prev: prevMonthWindow(), sprint: sprintWindow() })
  return ariveValues(stats, biz)
}

// Maps each tab's metric keys to a number. Manual keys come from the
// metrics_daily rollup; live/derived are computed here.
function computeValues(tab, biz, data) {
  const bizFilter = (rows) => (biz === 'all' ? rows : rows.filter((r) => r.business_id === biz))
  if (tab === 'daily') {
    const today = data.series.filter((r) => r.date === todayKey())
    const manual = rollupMetrics(bizFilter(today))
    const syncedToday = callsByDay(bizFilter(data.callRows))[todayKey()] || 0
    return { ...manual, calls: Number(manual.calls || 0) + syncedToday }
  }
  if (tab === 'weekly') {
    const manual = rollupMetrics(bizFilter(data.week))
    return {
      ...manual,
      weekly_conversations:
        Number(manual.realtor_convos || 0) + Number(manual.bizowner_convos || 0),
      calls_weekly: Number(manual.calls || 0) + callsSince(bizFilter(data.callRows), weekStart()),
    }
  }
  if (tab === 'monthly') {
    const manual = rollupMetrics(bizFilter(data.month))
    const win = monthWindow()
    const arive = ariveFor(data, biz)
    // Board columns from the FUB stage tags (bay-stages.ts).
    const stageCounts = deriveStageCounts(data.activeRows, ['Application/Estimate Sent', 'Application Received', 'Pre-Approved', 'Disclosed'])
    const dbTotal =
      biz === 'all' ? data.bayContacts + data.mpgContacts
      : biz === 'bay' ? data.bayContacts
      : data.mpgContacts
    return {
      ...manual,
      // Application Received counts as pre-approval production, as before the
      // Pre-Approved column; Disclosed files were pre-approved first.
      pre_approvals: stageCounts['Application Received'] + stageCounts['Pre-Approved'] + stageCounts.Disclosed,
      applications: stageCounts['Application/Estimate Sent'],
      loans_closed: arive.loans_closed,
      loan_volume: arive.loan_volume,
      pipeline_value: arive.pipeline_value,
      db_total: dbTotal,
      calls_monthly: Number(manual.calls || 0) + callsSince(bizFilter(data.callRows), win.from),
    }
  }
  if (tab === 'sprint') {
    return { ...rollupMetrics(bizFilter(sprintRows(data.sprint))), bay_funded_loans: ariveFor(data, biz).bay_funded_loans }
  }
  // revenue
  return revenueValues(rollupMetrics(bizFilter(data.month)), ariveFor(data, biz))
}
