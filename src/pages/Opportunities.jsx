// Bayway Opportunities (Database Opportunity Agent, spec "Sales OS UI").
// Today: the daily past-client picks as cards with the call-prep note and
// quick actions. History: every pick and its outcome. Review: medium-
// confidence property matches to accept or reject. Coverage: how much of the
// past-client list has property data and how much was touched lately.
// Every estimate is labeled "Estimate" with its source and date.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import PersonLink from '../components/PersonLink'
import { showToast } from '../components/Toaster'
import { isDemoMode } from '../lib/supabase'
import { friendlyError } from '../lib/friendlyError'
import {
  OUTCOMES, REASON_LABEL, centralToday, isStale, loadPicks, loadEstimates, logOutcome,
  loadReviews, decideReview, loadCoverage, IMPORT_SOURCES, importMatchFile,
  loadRefi, saveRefi, buildRefiSetting,
} from '../lib/opportunities'
import {
  COMP_CHOICES, PAR_TYPES, refiMath, rulesFrom, parIsFresh, parFor, remainingMonths,
} from '../../supabase/functions/_shared/refi-math.ts'
import { Loading, SkeletonRows } from '../components/ui/Skeleton'

const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'history', label: 'History' },
  { id: 'review', label: 'Review' },
  { id: 'coverage', label: 'Coverage' },
]
const STATUS_LABEL = { pending: 'Pending', connected: 'Connected', no_answer: 'No answer', skipped: 'Skipped', not_a_fit: 'Not a fit', called: 'Called' }
const SOURCE_LABEL = { arive: 'Arive', title_rep: 'title rep', hcad: 'Harris County', fbcad: 'Fort Bend County', mcad: 'Montgomery County', paid: 'paid data', manual: 'manual' }

const money = (n) => (n == null ? null : `$${Math.round(Number(n) / 1000).toLocaleString()}k`)
const nameOf = (c) => c?.name || [c?.raw?.firstName, c?.raw?.lastName].filter(Boolean).join(' ') || 'Unknown'

function Chips({ codes }) {
  if (!codes?.length) return <span className="rounded-full border border-line2 px-2 py-0.5 text-caption text-muted">Check-in</span>
  return (
    <span className="flex flex-wrap gap-1">
      {codes.map((c) => (
        <span key={c} className="rounded-full border border-line2 px-2 py-0.5 text-caption text-muted">{REASON_LABEL[c] || c}</span>
      ))}
    </span>
  )
}

function List({ title, items }) {
  if (!items?.length) return null
  return (
    <div>
      <div className="text-caption font-semibold uppercase tracking-wide text-dim">{title}</div>
      <ul className="mt-1 list-disc pl-5 text-body">
        {items.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
    </div>
  )
}

function Estimates({ info }) {
  const e = info?.estimate
  const p = info?.property
  if (!e && !p) return <p className="text-caption text-muted">No property matched yet.</p>
  const src = p?.source ? SOURCE_LABEL[p.source] || p.source : 'Arive'
  const asOf = e?.computed_at ? new Date(e.computed_at).toLocaleDateString() : null
  const rows = [
    p?.address && ['Property', [p.address, p.city].filter(Boolean).join(', ')],
    e?.est_rate != null && ['Rate at purchase', `${Number(e.est_rate).toFixed(3)}%`],
    e?.est_value != null && ['Value', money(e.est_value)],
    e?.est_balance != null && ['Balance', money(e.est_balance)],
    e?.est_equity != null && ['Equity', money(e.est_equity)],
    e?.years_owned != null && ['Owned', `${Number(e.years_owned).toFixed(1)} years`],
  ].filter(Boolean)
  return (
    <div className="rounded-lg bg-[color:var(--chrome-soft)] p-3 text-caption">
      <div className="mb-1 font-semibold text-dim">Estimate · {src}{asOf ? ` · ${asOf}` : ''}</div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {rows.map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="num">{v}</dd></div>
        ))}
      </dl>
      <p className="mt-1 text-dim">For ranking only. Never quote these numbers.</p>
    </div>
  )
}

// 6.25 -> "6.25%", 1.5 -> "1.5%" (up to 3 decimals, no trailing zeros).
const pct = (n) => `${Number(Number(n).toFixed(3))}%`
const dollars = (n) => `$${Math.round(Number(n)).toLocaleString()}`
const COLOR = {
  green: { label: 'Green', cls: 'border-[color:var(--pos-line)] text-[color:var(--pos-ink)]' },
  yellow: { label: 'Yellow', cls: 'border-[color:var(--warn-line)] text-[color:var(--warn-ink)]' },
  red: { label: 'Red', cls: 'border-line2 text-muted' },
}

// Today's par rate and the comp switcher. Saved to settings.refi; the
// nightly picks use it while it's fresh (4 days).
function ParStrip({ refi, today, onSaved }) {
  const rules = rulesFrom(refi)
  const fresh = parIsFresh(refi?.par, today, rules)
  const [rates, setRates] = useState(() => Object.fromEntries(PAR_TYPES.map((t) => [t.key, refi?.par?.rates?.[t.key] ?? ''])))
  const [comp, setComp] = useState(rules.comp_pct)
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    const built = buildRefiSetting(refi, { rates, comp }, today)
    if (built.error) { showToast({ tone: 'error', text: built.error }); return }
    setBusy(true)
    const res = await saveRefi(built.value)
    setBusy(false)
    if (!res.ok) { showToast({ tone: 'error', text: `Not saved: ${res.error}` }); return }
    showToast({ tone: 'ok', text: "Par rate saved. Tomorrow's picks use it." })
    onSaved(built.value)
  }
  const status = !refi?.par?.on ? 'No par rate yet: picks use the rate gap.'
    : fresh ? `Set ${refi.par.on === today ? 'today' : refi.par.on}.`
    : `Last set ${refi.par.on}: too old, so picks use the rate gap.`
  return (
    <form data-par-strip onSubmit={save} className="flex flex-wrap items-end gap-3 rounded-card border border-line bg-panel p-3 text-body">
      <div className="w-full text-caption font-semibold uppercase tracking-wide text-dim">Today's par rate</div>
      {PAR_TYPES.map((t) => (
        <label key={t.key} className="flex flex-col gap-0.5 text-caption text-muted">
          {t.label}
          <input aria-label={`${t.label} par rate`} inputMode="decimal" value={rates[t.key]} placeholder="–"
            onChange={(e) => setRates((x) => ({ ...x, [t.key]: e.target.value }))}
            className="num w-24 rounded-lg border border-line2 bg-transparent px-2 py-1 text-body" />
        </label>
      ))}
      <label className="flex flex-col gap-0.5 text-caption text-muted">
        Comp
        <select aria-label="Comp" value={comp} onChange={(e) => setComp(Number(e.target.value))}
          className="rounded-lg border border-line2 bg-transparent px-2 py-1 text-body">
          {COMP_CHOICES.map((c) => <option key={c} value={c}>{pct(c)}</option>)}
        </select>
      </label>
      <button type="submit" disabled={busy} className="min-h-[36px] rounded-lg border border-line2 px-3 font-medium hover:bg-hoverbg disabled:opacity-50">
        {busy ? 'Saving…' : 'Save'}
      </button>
      <span data-par-status className="text-caption text-muted">{status} Costs {dollars(rules.cost_flat)}, needs a {pct(rules.min_drop)} drop and payback in {rules.max_payback_months} months.</span>
    </form>
  )
}

// Refi math for one pick, from the estimate and today's par rate.
function RefiBox({ info, refi, today }) {
  const e = info?.estimate
  const rules = rulesFrom(refi)
  if (!e || e.est_rate == null || !refi?.par?.rates || !parIsFresh(refi.par, today, rules)) return null
  const inp = e.inputs || {}
  const newRate = parFor(refi.par, inp.loan_type)
  const r = refiMath({
    rate: e.est_rate, newRate, balance: e.est_balance,
    remainingMonths: remainingMonths(inp.recording_date, inp.term_months, new Date()), rules,
  })
  if (!r.color) return null
  const look = COLOR[r.color]
  const rows = [
    ['Rate now → par', `${pct(e.est_rate)} → ${pct(newRate)}`],
    ['Drop', pct(r.drop)],
    r.savings != null && ['Saves a month', dollars(r.savings)],
    r.paybackMonths != null && ['Payback', `${r.paybackMonths} months`],
    r.comp != null && [`Comp at ${pct(rules.comp_pct)}`, dollars(r.comp)],
  ].filter(Boolean)
  return (
    <div data-refi={r.color} className="rounded-lg bg-[color:var(--chrome-soft)] p-3 text-caption">
      <div className="mb-1 flex items-center gap-2 font-semibold text-dim">
        Refi math
        <span className={`rounded-full border px-2 ${look.cls}`}>{look.label}</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {rows.map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="num">{v}</dd></div>
        ))}
      </dl>
      <p className="mt-1 text-dim">{r.why}. Estimate for ranking; never quote it.</p>
    </div>
  )
}

function PickCard({ pick, info, refi, today, onLogged }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const n = pick.ai_note || {}
  const done = pick.status !== 'pending'
  const log = async (outcome) => {
    if (busy) return
    setBusy(true)
    try {
      const res = await logOutcome(pick, outcome, note)
      if (!res.ok) showToast({ tone: 'error', text: `Not saved: ${res.error}` })
      else {
        showToast({ tone: 'ok', text: res.fub === 'ok' ? 'Logged and noted in FUB' : 'Logged (FUB write-back is off)' })
        onLogged()
      }
    } catch (e) {
      showToast({ tone: 'error', text: friendlyError(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="rounded-card border border-line bg-panel p-4" data-pick={pick.id}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-caption text-dim">#{pick.rank} · {pick.kind === 'check_in' ? 'Relationship check-in' : 'Mortgage review'}{n.fallback ? ' · template note' : ''}</div>
          <h3 className="text-ui font-semibold">
            <PersonLink id={pick.contact_id}>{nameOf(pick.contacts)}</PersonLink>
          </h3>
          <p className="text-body">{n.headline}</p>
        </div>
        <Chips codes={pick.reason_codes} />
      </header>
      <div className="mt-3 grid gap-3 md:grid-cols-[1fr_260px]">
        <div className="flex flex-col gap-2">
          <List title="Why now" items={n.why_now} />
          <List title="Known" items={n.known} />
          <List title="Find out" items={n.unknown} />
          {n.opener && (
            <div>
              <div className="text-caption font-semibold uppercase tracking-wide text-dim">Opener</div>
              <p className="text-body italic">{n.opener}</p>
            </div>
          )}
          {n.channel && <p className="text-caption text-muted">Channel: {n.channel}</p>}
          <List title="Don't say" items={n.do_not_say} />
        </div>
        <div className="flex flex-col gap-2">
          <Estimates info={info} />
          <RefiBox info={info} refi={refi} today={today} />
        </div>
      </div>
      {done ? (
        <p className="mt-3 text-body font-semibold">{STATUS_LABEL[pick.status]}{pick.outcome_note ? `: ${pick.outcome_note}` : ''}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Note for FUB (optional)"
            className="w-full rounded-lg border border-line2 bg-transparent p-2 text-body"
          />
          <div className="flex flex-wrap gap-2">
            {OUTCOMES.map((o) => (
              <button key={o.key} type="button" disabled={busy} onClick={() => log(o.key)}
                className="min-h-[36px] rounded-lg border border-line2 px-3 text-body font-medium hover:bg-hoverbg disabled:opacity-50">
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  )
}

function TodayTab({ picks, infos, reload, today, refi }) {
  const list = picks.filter((p) => p.pick_date === today || (p.status === 'pending' && !isStale(p, today)))
  if (!list.length) return <p className="text-body text-muted">No picks for today yet. The list is built each weekday before the 7:30 AM briefing.</p>
  return <div className="flex flex-col gap-3">{list.map((p) => <PickCard key={p.id} pick={p} info={infos.get(p.contact_id)} refi={refi} today={today} onLogged={reload} />)}</div>
}

function HistoryTab({ picks }) {
  if (!picks.length) return <p className="text-body text-muted">No picks yet.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-body">
        <thead><tr className="text-left text-caption text-dim"><th className="py-1 pr-3">Date</th><th className="pr-3">Name</th><th className="pr-3">Why</th><th className="pr-3">Outcome</th><th>Note</th></tr></thead>
        <tbody>
          {picks.map((p) => (
            <tr key={p.id} className="border-t border-line align-top">
              <td className="num py-1.5 pr-3">{p.pick_date}</td>
              <td className="pr-3"><PersonLink id={p.contact_id}>{nameOf(p.contacts)}</PersonLink></td>
              <td className="pr-3"><Chips codes={p.reason_codes} /></td>
              <td className="pr-3">{STATUS_LABEL[p.status] || p.status}</td>
              <td className="text-muted">{p.outcome_note || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Upload a filled-in past_client_match_file.csv (title rep or county match).
function ImportBox({ onDone }) {
  const [source, setSource] = useState('hcad')
  const [busy, setBusy] = useState(false)
  const run = async (file) => {
    if (!file || busy) return
    setBusy(true)
    try {
      const res = await importMatchFile(source, await file.text())
      if (!res?.ok) showToast({ tone: 'error', text: `Import failed: ${res?.error || 'unknown error'}` })
      else {
        showToast({ tone: 'ok', text: `${res.accepted} saved, ${res.review} to review, ${res.dropped} not matched` })
        onDone()
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-panel p-3 text-body">
      <span className="font-semibold">Import match file</span>
      <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded-lg border border-line2 bg-transparent px-2 py-1">
        {IMPORT_SOURCES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
      <label className="cursor-pointer rounded-lg border border-line2 px-3 py-1 font-medium hover:bg-hoverbg">
        {busy ? 'Importing…' : 'Choose CSV'}
        <input type="file" accept=".csv,text/csv" className="hidden" disabled={busy}
          onChange={(e) => { run(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      <span className="text-caption text-muted">Sure matches are saved; possible ones show up below.</span>
    </div>
  )
}

function ReviewTab() {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(null)
  const load = useCallback(() => loadReviews().then(setRows, (e) => showToast({ tone: 'error', text: friendlyError(e) })), [])
  useEffect(() => { load() }, [load])
  const decide = async (r, d) => {
    setBusy(r.id)
    try {
      await decideReview(r, d)
      setRows((x) => x.filter((y) => y.id !== r.id))
    } catch (e) {
      showToast({ tone: 'error', text: friendlyError(e) })
    } finally {
      setBusy(null)
    }
  }
  if (!rows) return <Loading label="Loading opportunities"><SkeletonRows rows={6} /></Loading>
  if (!rows.length) return (
    <div className="flex flex-col gap-2">
      <ImportBox onDone={load} />
      <p className="text-body text-muted">Nothing to review.</p>
    </div>
  )
  return (
    <div className="flex flex-col gap-2">
      <ImportBox onDone={load} />
      <p className="text-caption text-muted">{rows.length} possible matches. Accept saves the property; reject drops it.</p>
      {rows.map((r) => {
        const c = r.candidate || {}
        return (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-panel p-3">
            <div className="text-body">
              <PersonLink id={r.contact_id}>{nameOf(r.contacts)}</PersonLink>
              <div className="text-muted">{[c.address, c.city, c.zip].filter(Boolean).join(', ')}{c.recording_date ? ` · bought ${c.recording_date}` : ''}{c.market_value ? ` · ${money(c.market_value)}` : ''}</div>
              {c.note && <div className="text-caption text-dim">{c.note}</div>}
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={busy === r.id} onClick={() => decide(r, 'accept')} className="min-h-[36px] rounded-full border border-line2 px-3 font-medium hover:bg-hoverbg disabled:opacity-50">Accept</button>
              <button type="button" disabled={busy === r.id} onClick={() => decide(r, 'reject')} className="min-h-[36px] rounded-full border border-line2 px-3 text-muted hover:bg-hoverbg disabled:opacity-50">Reject</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function CoverageTab() {
  const [c, setC] = useState(null)
  useEffect(() => { loadCoverage().then(setC, (e) => showToast({ tone: 'error', text: friendlyError(e) })) }, [])
  if (!c) return <Loading label="Loading coverage"><SkeletonRows rows={4} /></Loading>
  const pct = (n) => (c.total ? `${Math.round((n / c.total) * 100)}%` : '0%')
  const rows = [
    ['Past clients', c.total.toLocaleString(), ''],
    ['With property data', c.withProperty.toLocaleString(), pct(c.withProperty)],
    ['Touched in the last 90 days', c.touched90.toLocaleString(), pct(c.touched90)],
    ['Touched in the last 180 days', c.touched180.toLocaleString(), pct(c.touched180)],
    ['Matches waiting for review', c.pendingReview.toLocaleString(), ''],
  ]
  return (
    <table className="w-full max-w-lg text-body">
      <tbody>
        {rows.map(([k, v, p]) => (
          <tr key={k} className="border-t border-line"><td className="py-1.5 pr-3">{k}</td><td className="num pr-3 text-right">{v}</td><td className="num text-right text-muted">{p}</td></tr>
        ))}
      </tbody>
    </table>
  )
}

export default function Opportunities() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'today'
  const [picks, setPicks] = useState(null)
  const [infos, setInfos] = useState(new Map())
  const today = useMemo(() => centralToday(), [])
  const [refi, setRefi] = useState(null)
  useEffect(() => {
    loadRefi().then(setRefi, (e) => { setRefi({}); showToast({ tone: 'error', text: friendlyError(e) }) })
  }, [])

  const reload = useCallback(async () => {
    try {
      const p = await loadPicks()
      setPicks(p)
      const ids = [...new Set(p.filter((x) => x.status === 'pending' || x.pick_date === today).map((x) => x.contact_id))]
      setInfos(await loadEstimates(ids))
    } catch (e) {
      setPicks([])
      showToast({ tone: 'error', text: friendlyError(e) })
    }
  }, [today])
  useEffect(() => { reload() }, [reload])

  return (
    <div className="flex flex-col gap-4 pt-4">
      <PageHeader eyebrow="Bayway" title="Past clients" subtitle="Past clients worth a call today, with why and what to say." />
      <div role="tablist" aria-label="Opportunities" className="flex gap-5 border-b border-line">
        {TABS.map((t) => (
          <button key={t.id} role="tab" type="button" aria-selected={tab === t.id}
            onClick={() => setParams(t.id === 'today' ? {} : { tab: t.id }, { replace: true })}
            className={`-mb-px border-b-2 pb-2 text-body ${tab === t.id ? 'border-[color:var(--text)] font-semibold' : 'border-transparent text-muted'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'today' && refi && <ParStrip key={refi?.par?.on || 'none'} refi={refi} today={today} onSaved={setRefi} />}
      {isDemoMode && <p className="text-body text-muted">Connect Supabase to see past-client picks.</p>}
      {!isDemoMode && picks === null && tab !== 'review' && tab !== 'coverage' && <Loading label="Loading picks"><SkeletonRows rows={5} /></Loading>}
      {!isDemoMode && picks && tab === 'today' && <TodayTab picks={picks} infos={infos} reload={reload} today={today} refi={refi} />}
      {!isDemoMode && picks && tab === 'history' && <HistoryTab picks={picks} />}
      {!isDemoMode && tab === 'review' && <ReviewTab />}
      {!isDemoMode && tab === 'coverage' && <CoverageTab />}
    </div>
  )
}
