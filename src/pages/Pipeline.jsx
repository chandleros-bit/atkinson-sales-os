import { useEffect, useRef, useState, useCallback } from 'react'
import { supabase, isDemoMode } from '../lib/supabase'
import { demoBayPipeline, demoMpgLeads } from '../lib/demoData'
import { fetchAllSettled } from '../lib/fetchAll'
import { lastTouchLabel, daysSince, STALE_TOUCH_DAYS } from '../lib/overview'
import { buildColumns, MPG_LEAD_FLOW, LOAN_FLOW_ORDER, dropTargetFor, withPendingMoves } from '../lib/pipeline'
import { cardHealth, sortByHealth, columnSummary, healthMix, mixLabel } from '../lib/cardHealth'
import { withSignals } from '../lib/quiet'
import { fetchTouches } from '../lib/touches'
import { closingColumns, withoutClosingContacts } from '../lib/closingColumns'
import { boardGroups } from '../lib/boardGroups'
import { fetchLoans } from '../lib/loansData'
import { usePriorityQueue } from '../lib/usePriorityQueue'
import { useNow } from '../lib/useNow'
import { useWritebackFlags, invokeCrmAction } from '../lib/writeback'
import { buildActionRequest, summarizeResult, needsNextStepPrompt, LOST_REASONS, LOST_WARNING } from '../lib/crmActions'
import { docsState, docSummary, isDocAging } from '../lib/borrowerDocs'
import PersonLink from '../components/PersonLink'
import PageHeader from '../components/PageHeader'
import { Bone, Loading, SkeletonRows, SkeletonTiles } from '../components/ui/Skeleton'
import HealthPills from '../components/HealthPills'
import StageProgress from '../components/StageProgress'
import QuickActions, { NextStepPrompt } from '../components/QuickActions'
import { showToast } from '../components/Toaster'
import { useIsMobile } from '../components/UpNextRow'
import ParkSheet from '../components/ParkSheet'
import Icon from '../components/Icon'
import { openPerson } from '../components/PersonSheet'
import { formatPhone } from '../lib/phone'
import { VIEWS, SORTS, TEMP_FILTERS, filterRows, filterByTemperature, sortRows, pipelineKpis, leadSource } from '../lib/pipelineView'
import { useLeadRatings } from '../lib/useLeadRatings'
import { withRatings } from '../lib/leadRatings'
import { useForecast } from '../lib/useForecastInputs'
import { PAGE_SIZE, pageSlice } from '../lib/paging'
import Pager from '../components/Pager'
import { useAuth } from '../context/AuthContext'
import { friendlyError } from '../lib/friendlyError'
import Modal from '../components/ui/Modal'

function BizHeader({ biz, note }) {
  const isMpg = biz === 'mpg'
  return (
    <PageHeader
      eyebrow={isMpg ? 'MPG · Zoho' : 'Bayway · FollowUpBoss'}
      eyebrowColor={isMpg ? 'var(--mpg-ink)' : 'var(--bay-ink)'}
      title={isMpg ? 'Merchant Pipeline' : 'Mortgage Pipeline'}
      note={note}
      subtitle={isMpg ? 'Every open Zoho lead, by lead status.' : 'Every active Bayway lead, from first call to application received.'}
    />
  )
}

// ---- Views: KPI cards, toolbar, List, By stage ---------------------------------

const VIEW_KEY = 'pipeline-view'
function savedView() {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return VIEWS.some((x) => x.id === v) ? v : 'list'
  } catch {
    return 'list'
  }
}

const ink = (biz) => (biz === 'mpg' ? 'var(--mpg-ink)' : 'var(--bay-ink)')
const soft = (biz) => (biz === 'mpg' ? 'var(--mpg-soft)' : 'var(--bay-soft)')
const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1000)}K`)
const telOf = (phone) => String(phone || '').replace(/[^\d+]/g, '')
// MPG rows are merchant-first (the company is the deal); Bayway is person-first.
const headline = (r, biz) => (biz === 'mpg' ? r.company || r.name : r.name) || '(no name)'
const initials = (s) =>
  String(s || '?')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

function Avatar({ r, biz, size = 38 }) {
  return (
    <div
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-full text-body font-bold"
      style={{ width: size, height: size, background: soft(biz), color: ink(biz) }}
    >
      {initials(headline(r, biz))}
    </div>
  )
}

// A lead's phone as a tap-to-call link (List and By stage); the same
// `Call <name>` label the board card uses.
function PhoneLink({ r, biz }) {
  return (
    <a href={`tel:${telOf(r.phone)}`} aria-label={`Call ${headline(r, biz) || '(no name)'}`} className="hover:text-[color:var(--chrome)] focus-visible:text-[color:var(--chrome)]">
      {formatPhone(r.phone)}
    </a>
  )
}

function KpiCards({ kpis, biz }) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
      {kpis.map((k) => (
        <section key={k.id} data-kpi={k.id} className="cc-card flex flex-col overflow-hidden">
          <div className="flex-1 p-4 sm:p-5">
            <div
              className="grid h-10 w-10 place-items-center rounded-lg border border-line"
              style={{ color: k.tone === 'neg' ? 'var(--neg-ink)' : ink(biz) }}
            >
              <Icon name={k.icon} size={20} />
            </div>
            <div className="mt-4 text-body text-muted sm:mt-5 sm:text-ui">{k.label}</div>
            <div className="num mt-1 text-title font-semibold tracking-[-0.6px] sm:text-title">{k.value}</div>
          </div>
          <div className="border-t border-line bg-panel2 px-4 py-2.5 text-body text-dim sm:px-5">{k.foot}</div>
        </section>
      ))}
    </div>
  )
}

function Toolbar({ view, onView, sort, onSort, temp, onTemp, query, onQuery }) {
  // "Pays first" is a money sort: not for the assistant login.
  const { role } = useAuth() || {}
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div role="group" aria-label="View" className="flex gap-0.5 rounded-lg border border-line2 bg-panel p-[3px]">
          {VIEWS.map((v) => {
            const on = v.id === view
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={on}
                onClick={() => onView(v.id)}
                className={`flex min-h-[36px] items-center gap-2 rounded-lg px-3 text-ui ${
                  on ? 'btn-primary font-semibold' : 'font-medium text-muted hover:text-[color:var(--text)]'
                }`}
              >
                <Icon name={v.icon} size={16} />
                {v.label}
              </button>
            )
          })}
        </div>
        <label className="flex h-[42px] items-center gap-2 rounded-lg border border-line2 bg-panel px-3 text-muted">
          <Icon name="list" size={16} />
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => onSort(e.target.value)}
            className="bg-transparent text-ui font-medium text-ink2 outline-none"
          >
            {SORTS.filter((o) => o.id !== 'pays_first' || role !== 'assistant').map((o) => (
              <option key={o.id} value={o.id}>
                Sort: {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-[42px] items-center gap-2 rounded-lg border border-line2 bg-panel px-3 text-muted">
          <select
            aria-label="Temperature"
            value={temp}
            onChange={(e) => onTemp(e.target.value)}
            className="bg-transparent text-ui font-medium text-ink2 outline-none"
          >
            {TEMP_FILTERS.map((o) => (
              <option key={o.id} value={o.id}>
                Temperature: {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex h-[42px] w-full items-center gap-2.5 rounded-lg border border-line2 bg-panel px-3 text-dim sm:w-[280px]">
        <Icon name="search" />
        <input
          aria-label="Search this pipeline"
          placeholder="Search name, company, phone, source"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-ui text-[color:var(--text)] outline-none"
        />
      </label>
    </div>
  )
}

function Touch({ r }) {
  const d = daysSince(r.last_touch_at)
  const stale = d === null || d >= STALE_TOUCH_DAYS
  return (
    <span className={`num text-ui ${stale ? 'font-semibold' : ''}`} style={{ color: stale ? 'var(--warn-ink)' : 'var(--ink2)' }}>
      {r.last_touch_at ? lastTouchLabel(r.last_touch_at) : 'No contact yet'}
    </span>
  )
}

function DocsCell({ r }) {
  const state = docsState(r)
  if (state === 'untracked') return <span className="text-body text-dim">Not tracked</span>
  if (state === 'clear') return <span className="text-body font-semibold" style={{ color: 'var(--pos-ink)' }}>✓ All in</span>
  const aging = isDocAging(r.docs_oldest_requested_at)
  const days = daysSince(r.docs_oldest_requested_at)
  return (
    <span className="text-body font-semibold" style={{ color: aging ? 'var(--warn-ink)' : 'var(--ink2)' }} title={docSummary(r.docs_outstanding)}>
      {r.docs_outstanding_count} missing{days !== null ? ` · ${days}d` : ''}
    </span>
  )
}

function StageCell({ r }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-ui">{r.stage || '—'}</div>
      <StageProgress stage={r.stage} className="mt-1.5" />
    </div>
  )
}

function MoreButton({ r, biz }) {
  return (
    <button
      type="button"
      aria-label={`Open ${headline(r, biz)}`}
      onClick={() => openPerson(r.id)}
      className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-hoverbg"
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="5" cy="12" r="1.7" />
        <circle cx="12" cy="12" r="1.7" />
        <circle cx="19" cy="12" r="1.7" />
      </svg>
    </button>
  )
}

// Every column shares one set of proportional tracks, so the header and each
// row (separate grids) always line up.
const LIST_COLS = {
  bay: 'minmax(0,2.1fr) minmax(0,1.7fr) minmax(0,1.7fr) minmax(0,1.1fr) minmax(0,1fr) minmax(0,0.9fr) 40px',
  mpg: 'minmax(0,2.3fr) minmax(0,1.5fr) minmax(0,1.8fr) minmax(0,1.2fr) minmax(0,0.9fr) 40px',
}
const LIST_HEAD = {
  bay: [['Lead name', 'user'], ['Stage', 'layers'], ['Health', 'pulse'], ['Contact', 'phone'], ['Docs', 'doc'], ['Last touch', 'clock']],
  mpg: [['Merchant', 'user'], ['Status', 'layers'], ['Health', 'pulse'], ['Contact', 'phone'], ['Last touch', 'clock']],
}

// 25 leads a page; Prev / Next scroll back to the top of the list.
// Where the lead came from (FUB source / Zoho Lead_Source), on every row and card.
function SourcePill({ r, className = '' }) {
  const source = leadSource(r)
  if (!source) return null
  return (
    <span
      title={`Lead source: ${source}`}
      data-lead-source
      className={`inline-block max-w-[160px] flex-none truncate rounded-full border border-line2 px-2 py-px align-middle text-micro font-semibold leading-[16px] text-muted ${className}`}
    >
      {source}
    </span>
  )
}

function ListView({ rows, biz, rules, now }) {
  const mobile = useIsMobile()
  const top = useRef(null)
  const [page, setPage] = useState(1)
  const slice = pageSlice(rows, page)
  const turn = (p) => {
    setPage(p)
    top.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }
  const pager = <Pager slice={slice} total={rows.length} onPage={turn} label="List pages" className="mt-4" />
  const health = (r) => (rules ? cardHealth(r, rules, now) : null)
  if (mobile) {
    return (
      <div ref={top} className="mt-4 flex scroll-mt-4 flex-col gap-2.5" data-view="list">
        {slice.rows.map((r) => (
          <article key={r.id} data-row-id={r.id} className="cc-card p-3.5">
            <div className="flex items-center gap-3">
              <Avatar r={r} biz={biz} size={36} />
              <div className="min-w-0 flex-1">
                <PersonLink id={r.id} url={r.crm_profile_url} className="block truncate text-ui font-semibold">
                  {headline(r, biz)}
                </PersonLink>
                <div className="truncate text-body text-muted">
                  {r.phone ? <PhoneLink r={r} biz={biz} /> : r.email || 'no contact info'}
                </div>
              </div>
              <Touch r={r} />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="text-body text-muted">{r.stage}</span>
              <StageProgress stage={r.stage} />
              <SourcePill r={r} />
            </div>
            <HealthPills h={health(r)} className="mt-2" />
          </article>
        ))}
        {pager}
      </div>
    )
  }
  const cols = LIST_COLS[biz] || LIST_COLS.bay
  return (
    <div ref={top} className="mt-5 scroll-mt-4" data-view="list">
      <div className="overflow-x-auto">
      <div className="min-w-[980px]">
        <div
          className="grid h-[50px] items-center gap-3 rounded-lg border border-line bg-panel2 px-4 text-ui text-muted"
          style={{ gridTemplateColumns: cols }}
        >
          {(LIST_HEAD[biz] || LIST_HEAD.bay).map(([label, icon]) => (
            <span key={label} className="flex items-center gap-2">
              <Icon name={icon} size={16} strokeWidth={1.7} />
              {label}
            </span>
          ))}
          <span />
        </div>
        <div className="mt-2.5 flex flex-col gap-2.5">
          {slice.rows.map((r) => (
            <div
              key={r.id}
              data-row-id={r.id}
              className="grid min-h-[72px] items-center gap-3 rounded-lg border border-line bg-panel px-4 py-2.5 shadow-[var(--card-shadow)]"
              style={{ gridTemplateColumns: cols }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <Avatar r={r} biz={biz} />
                <div className="min-w-0">
                  <PersonLink id={r.id} url={r.crm_profile_url} className="block truncate text-ui font-semibold">
                    {headline(r, biz)}
                  </PersonLink>
                  {/* The source sits by the email, so a long one never cuts the name short. */}
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 truncate text-body text-muted">{(biz === 'mpg' ? r.name : r.email) || '—'}</span>
                    <SourcePill r={r} />
                  </div>
                </div>
              </div>
              <StageCell r={r} biz={biz} />
              <HealthPills h={health(r)} />
              <span className="num whitespace-nowrap text-ui">{r.phone ? <PhoneLink r={r} biz={biz} /> : '—'}</span>
              {biz !== 'mpg' && <DocsCell r={r} />}
              <Touch r={r} />
              <MoreButton r={r} biz={biz} />
            </div>
          ))}
        </div>
      </div>
      </div>
      {pager}
    </div>
  )
}

// One stage of the By stage view: 25 leads a page, its own Prev / Next.
function StageGroup({ col, biz, rules, now }) {
  const [page, setPage] = useState(1)
  const slice = pageSlice(col.cards, page)
  const summary = rules ? columnSummary(col.cards, rules, now) : ''
  return (
    <section aria-label={col.stage} data-group={col.stage} className="cc-card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-panel2 px-4 py-3 sm:px-5">
        <h2 className={`text-lead font-semibold ${col.isLost ? 'text-dim' : ''}`}>{col.stage}</h2>
        <StageProgress stage={col.stage} />
        {summary && <span className="text-body font-semibold" style={{ color: 'var(--neg-ink)' }}>{summary}</span>}
        <span className="num ml-auto rounded-full border border-line2 bg-panel px-2.5 text-body font-semibold text-ink2">
          {col.cards.length} {col.cards.length === 1 ? 'lead' : 'leads'}
        </span>
      </div>
      {slice.rows.map((r) => (
        <div key={r.id} data-row-id={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-3 first:border-t-0 sm:px-5">
          <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3">
            <Avatar r={r} biz={biz} size={34} />
            <PersonLink id={r.id} url={r.crm_profile_url} className="min-w-0 truncate text-ui font-semibold">
              {headline(r, biz)}
            </PersonLink>
            <SourcePill r={r} />
          </div>
          <span className="num flex-[0_1_160px] whitespace-nowrap text-ui">{r.phone ? <PhoneLink r={r} biz={biz} /> : '—'}</span>
          <HealthPills h={rules ? cardHealth(r, rules, now) : null} className="flex-[1_1_220px]" />
          <span className="flex-[0_0_96px] text-right">
            <Touch r={r} />
          </span>
          <MoreButton r={r} biz={biz} />
        </div>
      ))}
      <Pager slice={slice} total={col.cards.length} onPage={setPage} label={`${col.stage} pages`} className="border-t border-line bg-panel2 px-4 py-2 sm:px-5" />
    </section>
  )
}

function GroupedView({ columns, biz, rules, now }) {
  return (
    <div className="mt-5 flex flex-col gap-4" data-view="grouped">
      {columns
        .filter((c) => c.cards.length > 0)
        .map((col) => (
          <StageGroup key={col.stage} col={col} biz={biz} rules={rules} now={now} />
        ))}
    </div>
  )
}

// Docs live on Bayway cards only — there is no Arive and no sheet for MPG.
function DocsBlock({ r }) {
  const state = docsState(r)
  if (state === 'untracked') {
    return <div className="mt-1.5 text-micro text-dim">Docs not tracked</div>
  }
  if (state === 'clear') {
    return (
      <div className="mt-1.5 text-micro" style={{ color: 'var(--bay-ink)' }}>
        ✓ All docs received
      </div>
    )
  }
  const aging = isDocAging(r.docs_oldest_requested_at)
  const days = daysSince(r.docs_oldest_requested_at)
  return (
    <div className="mt-1.5">
      <div
        className={`text-micro ${aging ? 'font-semibold' : 'text-muted'}`}
        style={aging ? { color: 'var(--bay-gold)' } : undefined}
      >
        {aging ? '⚠ ' : ''}
        {r.docs_outstanding_count} doc{r.docs_outstanding_count === 1 ? '' : 's'}
        {days !== null ? ` · oldest ${days}d` : ''}
      </div>
      <div className="truncate text-micro text-muted">{docSummary(r.docs_outstanding)}</div>
      {/* The assistant's own note from the sheet's Notes column — why a doc is
          still outstanding. Only shown here, in the outstanding state: on a
          cleared or untracked card it has nothing to explain, and the board's
          value is scanning a column in one pass. */}
      {r.doc_notes ? (
        <div className="truncate text-micro text-dim">{r.doc_notes}</div>
      ) : null}
    </div>
  )
}

// One line, truncated. Omitted entirely when there is no note — an empty quote
// reads as "they said nothing" rather than "we have nothing on record".
function LastNote({ r }) {
  if (!r.last_note_snippet) return null
  const d = daysSince(r.last_note_at)
  return (
    <div className="mt-1.5 truncate text-micro text-muted">
      💬 “{r.last_note_snippet}”
      {d !== null ? <span className="text-dim"> · {d}d</span> : null}
    </div>
  )
}


function Card({ r, lost, biz, onDone, onPrompt, drag, health }) {
  const d = daysSince(r.last_touch_at)
  const stale = d === null || d >= STALE_TOUCH_DAYS
  const accent = biz === 'mpg' ? 'var(--mpg)' : 'var(--bay)'
  // MPG cards are merchant-first (the company is the deal); Bayway is person-first.
  const headline = biz === 'mpg' ? r.company || r.name : r.name
  const sub = biz === 'mpg' ? r.name || formatPhone(r.phone) || r.email : formatPhone(r.phone) || r.email
  return (
    <div
      className={`relative min-w-0 rounded-lg ${health?.quiet ? 'border border-neg-line bg-neg-bg' : 'border border-line bg-panel'} px-3 py-2.5 shadow-[var(--card-shadow)] ${
        drag && !r.moving ? 'cursor-grab active:cursor-grabbing' : ''
      } ${r.moving ? 'opacity-60' : ''}`}
      draggable={!!drag && !r.moving}
      onDragStart={
        drag
          ? (e) => {
              // Firefox only starts a drag when data is set.
              e.dataTransfer?.setData('text/plain', r.id)
              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
              drag.onStart(r.id)
            }
          : undefined
      }
      onDragEnd={drag ? drag.onEnd : undefined}
      data-card-id={r.id}
      data-quiet={health?.quiet ? 'true' : undefined}
    >
      <span
        className="absolute bottom-2 left-0 top-2 w-[3px] rounded-mark"
        style={{ background: lost ? 'var(--dim)' : health?.quiet ? 'var(--neg-ink)' : accent }}
      />
      {r.moving && (
        <span className="absolute right-2 top-2 text-micro font-semibold text-dim">Moving…</span>
      )}
      <PersonLink id={r.id} url={r.crm_profile_url} className="block w-full truncate text-body font-semibold">
        {headline || '(no name)'}
      </PersonLink>
      <div className="mt-0.5 truncate text-caption text-muted">
        {r.phone && sub === formatPhone(r.phone) ? (
          <a href={`tel:${telOf(r.phone)}`} aria-label={`Call ${headline || '(no name)'}`} className="hover:text-[color:var(--chrome)] focus-visible:text-[color:var(--chrome)]">
            {sub}
          </a>
        ) : (
          sub || 'no contact info'
        )}
      </div>
      <SourcePill r={r} className="mt-1" />
      <HealthPills h={health} className="mt-1.5" />
      <div
        className={`mt-1 text-micro ${stale ? 'font-semibold' : 'text-dim'}`}
        style={stale ? { color: 'var(--warn-ink)' } : undefined}
      >
        {r.last_touch_at ? lastTouchLabel(r.last_touch_at) : 'No contact yet'}
      </div>
      {biz !== 'mpg' && !lost && (
        <>
          <DocsBlock r={r} />
          <LastNote r={r} />
        </>
      )}
      <QuickActions
        size="xs"
        className="mt-2"
        businessId={biz === 'mpg' ? 'mpg' : 'bay'}
        contactId={r.id}
        contactName={r.name}
        hasPhone={!!r.phone}
        stage={r.stage}
        openTaskCount={r.open_task_count}
        onNeedsNextStep={onPrompt ? () => onPrompt(r) : undefined}
        onDone={onDone}
      />
    </div>
  )
}

// An Arive loan on the Closing columns: read-only (Arive is the source of
// truth), opens the borrower when Arive matched one.
function LoanCard({ r, health }) {
  const quiet = !!health?.quiet
  const when = r.funded_on ? `Funded ${r.funded_on.slice(5).replace('-', '/')}` : r.closing_on ? `Closes ${r.closing_on.slice(5).replace('-', '/')}` : 'No closing date'
  return (
    <div
      data-card-id={r.id}
      data-quiet={quiet ? 'true' : undefined}
      className={`relative min-w-0 rounded-lg border px-3 py-2.5 shadow-[var(--card-shadow)] ${quiet ? 'border-neg-line bg-neg-bg' : 'border-line bg-panel'}`}
    >
      <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-mark" style={{ background: quiet ? 'var(--neg-ink)' : 'var(--bay)' }} />
      {r.contact_id ? (
        <PersonLink id={r.contact_id} className="block w-full truncate text-body font-semibold">{r.name}</PersonLink>
      ) : (
        <div className="truncate text-body font-semibold">{r.name}</div>
      )}
      <div className="mt-0.5 truncate text-caption text-muted">
        {[r.amount != null ? money(r.amount) : null, r.lender, r.arive_stage].filter(Boolean).join(' · ')}
      </div>
      <div className="mt-1 text-caption text-dim">{when}</div>
      {quiet && <div className="mt-1 text-caption font-semibold text-neg-ink">{health.quiet.text}</div>}
    </div>
  )
}

// A stage column: its first 25 cards, then Show more (25 at a time).
function Column({ col, biz, onDone, onPrompt, drag, rules, now }) {
  // Closing columns (Arive) never take drops.
  const dragHere = col.isClosing ? null : drag
  const isOver = dragHere?.over === col.stage
  // A loan card shows no next step, so a Closing column counts quiet only.
  const quietCount = col.isClosing && rules ? col.cards.filter((r) => cardHealth(r, rules, now).quiet).length : 0
  const summary = !rules ? '' : col.isClosing ? (quietCount ? `${quietCount} quiet` : '') : columnSummary(col.cards, rules, now)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const cards = col.cards.slice(0, limit)
  const rest = col.cards.length - cards.length
  return (
    <div
      className="w-full min-w-0 overflow-hidden rounded-card border transition-colors"
      style={{
        borderColor: isOver ? 'var(--bay)' : 'var(--line)',
        background: isOver ? 'var(--bay-soft)' : 'var(--panel2)',
      }}
      onDragOver={
        dragHere
          ? (e) => {
              if (!dragHere.draggingId || dragHere.draggingStage === col.stage) return
              e.preventDefault()
              if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
              dragHere.onOver(col.stage)
            }
          : undefined
      }
      onDragLeave={
        dragHere ? (e) => !e.currentTarget.contains(e.relatedTarget) && dragHere.onOver(null) : undefined
      }
      onDrop={
        dragHere
          ? (e) => {
              e.preventDefault()
              dragHere.onDrop(col.stage)
            }
          : undefined
      }
      data-stage={col.stage}
    >
      <div className="border-b border-line bg-panel px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <span className={`min-w-0 text-body font-semibold leading-[18px] ${col.isLost ? 'text-dim' : ''}`}>
            {col.stage}
          </span>
          <span className="num flex-none text-caption leading-[18px] text-muted" data-col-count>
            {col.cards.length}
          </span>
        </div>
        {summary && <div className="mt-0.5 text-caption font-semibold" style={{ color: 'var(--neg-ink)' }}>{summary}</div>}
        {rules && col.cards.length > 0 && !col.isLost && <MixBar mix={healthMix(col.cards, rules, now, { loansOnly: col.isClosing })} />}
        <StageProgress stage={col.stage} className="mt-1.5" />
      </div>
      <div className="flex min-h-[64px] flex-col gap-2 p-2">
        {cards.map((r) =>
          r.isLoan ? (
            <LoanCard key={r.id} r={r} health={rules ? cardHealth(r, rules, now) : null} />
          ) : (
            <Card
              key={r.id}
              r={r}
              lost={col.isLost}
              biz={biz}
              onDone={onDone}
              onPrompt={onPrompt}
              drag={dragHere}
              health={rules ? cardHealth(r, rules, now) : null}
            />
          ),
        )}
        {col.cards.length === 0 && (
          <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-caption text-dim">
            {dragHere ? 'Drop a lead here' : 'Empty'}
          </div>
        )}
        {rest > 0 && (
          <button
            type="button"
            onClick={() => setLimit((n) => n + PAGE_SIZE)}
            className="min-h-[34px] rounded-lg border border-line2 bg-panel text-body font-semibold text-ink2 hover:bg-hoverbg"
          >
            Show {Math.min(rest, PAGE_SIZE)} more · {rest} left
          </button>
        )}
      </div>
    </div>
  )
}

// Phones: one stage at a time, picked from a row of stage chips, instead of
// side-by-side columns (every one as tall as the longest). Moves go through
// each card's Move stage action; there is no drag on touch.
function StageTabs({ columns, current, onPick }) {
  return (
    <div role="tablist" aria-label="Stage" className="sticky top-[57px] z-20 -mx-4 flex gap-2 overflow-x-auto bg-panel2/95 px-4 py-2 backdrop-blur">

      {columns.map((c) => {
        const on = c.stage === current.stage
        return (
          <button
            key={c.stage}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onPick(c.stage)}
            className="flex min-h-[36px] flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-body font-semibold"
            style={on ? { borderColor: 'var(--text)', color: 'var(--text)', background: 'var(--panel)' } : { borderColor: 'var(--line2)', color: 'var(--muted)' }}
          >
            {c.stage}
            <span className="num text-micro opacity-70">{c.cards.length}</span>
          </button>
        )
      })}
    </div>
  )
}

// The column's health at a glance: red needs you, amber has nothing booked
// or is stuck, green is on track. Widths are the card counts.
const MIX_TONES = [
  ['neg', 'var(--neg-ink)'],
  ['warn', 'var(--warn-ink)'],
  ['pos', 'var(--pos-ink)'],
]
function MixBar({ mix }) {
  const total = mix.neg + mix.warn + mix.pos
  if (!total) return null
  const label = mixLabel(mix)
  return (
    <div className="mt-1.5 flex h-[5px] gap-[2px] overflow-hidden rounded-full" role="img" aria-label={label} title={label} data-health-mix={`${mix.neg}/${mix.warn}/${mix.pos}`}>
      {MIX_TONES.filter(([k]) => mix[k] > 0).map(([k, color]) => (
        <span key={k} style={{ flex: mix[k], background: color, opacity: k === 'pos' ? 0.55 : 0.85 }} />
      ))}
    </div>
  )
}

// One open group at a time (mockup D): the others fold to slim rails, so the
// open group's columns get real width. Remembered in this browser.
const GROUP_KEY = 'pipeline-board-group'
function savedGroup() {
  try {
    return localStorage.getItem(GROUP_KEY)
  } catch {
    return null
  }
}

function GroupHead({ g }) {
  return (
    <div className="mb-2 flex items-baseline gap-2 border-b border-line pb-1.5">
      <span className="text-lead font-semibold">{g.label}</span>
      <span className="num text-body text-[color:var(--heading)]">{g.count}</span>
      {g.amount > 0 && <span className="num text-body text-[color:var(--heading)]">· {money(g.amount)}</span>}
    </div>
  )
}

// A folded group: its count, total and how many cards need you, standing
// on end. Click to open it; hold a dragged card over it to open it too.
function GroupRail({ g, needs, onOpen, drag }) {
  const timer = useRef(null)
  const takesDrops = !!drag && g.columns.some((c) => !c.isClosing)
  const clear = () => {
    clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => clear, [])
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${g.label}: ${g.count} card${g.count === 1 ? '' : 's'}${needs ? `, ${needs} need${needs === 1 ? 's' : ''} you` : ''}`}
      className="group flex min-h-[360px] w-full flex-col items-center gap-2.5 rounded-card border border-line bg-panel py-3 shadow-[var(--card-shadow)] transition-colors hover:border-[color:var(--chrome)] hover:bg-[color:var(--chrome-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--chrome)]"
      onDragEnter={
        takesDrops
          ? () => {
              if (drag.draggingId && !timer.current) timer.current = setTimeout(onOpen, 450)
            }
          : undefined
      }
      onDragOver={takesDrops ? (e) => e.preventDefault() : undefined}
      onDragLeave={takesDrops ? (e) => !e.currentTarget.contains(e.relatedTarget) && clear() : undefined}
      onDrop={takesDrops ? clear : undefined}
    >
      <span className="num text-lead font-semibold text-[color:var(--heading)]">{g.count}</span>
      {needs > 0 && (
        <span className="num rounded-full border border-neg-line bg-neg-bg px-1.5 text-micro font-semibold text-neg-ink" title={`${needs} need${needs === 1 ? 's' : ''} you`}>
          {needs}
        </span>
      )}
      <span className="text-body font-semibold text-[color:var(--heading)] [writing-mode:vertical-rl]">{g.label}</span>
      {g.amount > 0 && <span className="num text-micro text-muted [writing-mode:vertical-rl]">{money(g.amount)}</span>}
      <Icon name="chevronRight" size={16} className="mt-auto text-dim group-hover:text-[color:var(--chrome)]" />
    </button>
  )
}

// grouped: Bayway's Lead / In process / Closing, one open at a time.
function Board({ columns: all, biz, grouped = false, onDone, onPrompt, drag, rules, now }) {
  const mobile = useIsMobile()
  const [picked, setPicked] = useState(null)
  const [openKey, setOpenKey] = useState(savedGroup)
  // The columns in group order, so each group holds its own columns
  // (buildColumns puts unknown stages and Lost after the flow, the Closing
  // columns come after those; boardGroups puts them in Other, last).
  const heads = grouped ? boardGroups(all) : []
  const columns = heads.length > 0 ? heads.flatMap((g) => g.columns) : all
  if (mobile && columns.length > 0) {
    const current = columns.find((c) => c.stage === picked) || columns.find((c) => c.cards.length > 0) || columns[0]
    return (
      <div className="mt-4">
        <StageTabs columns={columns} current={current} onPick={setPicked} />
        <div className="mt-2">
          <Column col={current} biz={biz} onDone={onDone} onPrompt={onPrompt} rules={rules} now={now} />
        </div>
      </div>
    )
  }
  const grid = (cols) => (
    <div className="grid items-start gap-3" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
      {cols.map((col) => (
        <Column key={col.stage} col={col} biz={biz} onDone={onDone} onPrompt={onPrompt} drag={drag} rules={rules} now={now} />
      ))}
    </div>
  )
  if (heads.length === 0) {
    return (
      <div className="mt-5 pb-2" data-view="board">
        {grid(columns)}
      </div>
    )
  }
  const open = heads.find((g) => g.key === openKey) || heads.find((g) => g.key === 'lead') || heads[0]
  const pick = (key) => {
    setOpenKey(key)
    try {
      localStorage.setItem(GROUP_KEY, key)
    } catch {
      /* private mode: the pick lasts this visit */
    }
  }
  // Folded groups keep their columns in the page, hidden, so each column's
  // Show more survives a fold.
  return (
    <div className="mt-5 flex items-start gap-3 pb-2" data-view="board">
      {heads.map((g) => {
        const isOpen = g.key === open.key
        const needs = rules
          ? g.columns.reduce((n, c) => (c.isLost ? n : n + healthMix(c.cards, rules, now, { loansOnly: c.isClosing }).neg), 0)
          : 0
        return (
          <section
            key={g.key}
            data-board-group={g.key}
            data-span={g.columns.length}
            data-open={isOpen ? 'true' : 'false'}
            aria-label={g.label}
            className={isOpen ? 'min-w-0 flex-1' : 'sticky top-[72px] w-[76px] flex-none'}
          >
            {isOpen ? <GroupHead g={g} /> : <GroupRail g={g} needs={needs} onOpen={() => pick(g.key)} drag={drag} />}
            <div hidden={!isOpen}>{grid(g.columns)}</div>
          </section>
        )
      })}
    </div>
  )
}

// Off-flow moves while dragging, so parking a lead needs no scroll to the
// far-right column. Nurture and Credit Repair are separate FUB tags that share
// one column. Lost asks why first and leaves the board.
// MPG: Nurture and Closed Non-Compatible, the two end-of-road Lead Statuses.
const DROP_ZONES = {
  bay: [
    { key: 'nurture', stage: 'Nurture / Credit Repair', label: 'Nurture' },
    { key: 'credit_repair', stage: 'Nurture / Credit Repair', label: 'Credit Repair' },
    { key: 'lost', stage: 'Lost', needsReason: true },
    // Release 1 #10: off Up Next until a date, with a reason; no stage change.
    { key: 'waiting', stage: null, label: 'Waiting', waiting: true },
  ],
  mpg: [
    { key: 'nurture', stage: 'Nurture' },
    { key: 'closed_non_compatible', stage: 'Closed Non-Compatible' },
  ],
}
const PARKED_LABEL = { nurture: 'Nurture', credit_repair: 'Credit Repair' }
const CRM_NAME = { bay: 'FollowUpBoss', mpg: 'Zoho' }

function DropZones({ drag, biz }) {
  if (!drag?.draggingId) return null
  const zones = (DROP_ZONES[biz] || DROP_ZONES.bay).filter((z) => z.stage !== drag.draggingStage)
  if (zones.length === 0) return null
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap justify-center gap-3 border-t border-line bg-panel/95 px-4 py-3 backdrop-blur"
      data-drop-zones
    >
      {zones.map((z) => {
        const over = drag.over === `zone:${z.key}`
        return (
          <div
            key={z.key}
            data-zone={z.key}
            className="flex min-h-[56px] min-w-[240px] items-center justify-center rounded-card border-2 border-dashed px-4 text-body font-semibold transition-colors"
            style={{
              borderColor: over ? `var(--${biz === 'mpg' ? 'mpg' : 'bay'})` : 'var(--line2)',
              background: over ? `var(--${biz === 'mpg' ? 'mpg' : 'bay'}-soft)` : undefined,
              color: over ? `var(--${biz === 'mpg' ? 'mpg' : 'bay'}-ink)` : 'var(--muted)',
            }}
            onDragOver={(e) => {
              e.preventDefault()
              if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
              drag.onOver(`zone:${z.key}`)
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && drag.onOver(null)}
            onDrop={(e) => {
              e.preventDefault()
              drag.onDropZone(z)
            }}
          >
            Drop here: {z.label || z.stage}
          </div>
        )
      })}
    </div>
  )
}


// Per-business query + presentation config. MPG reads Zoho leads through
// v_mpg_contacts (0 deals today — the pipeline lives on leads); Bayway reads
// the FUB-derived v_active_pipeline. flowOrder curates the column order.
const HEALTH_COLUMNS = ', stage_since, crm_created_at, last_outbound_call_at, open_task_count, oldest_open_due_at, lead_source'

const PIPELINE = {
  bay: {
    view: 'v_active_pipeline',
    columns:
      'id, business_id, name, email, phone, last_touch_at, stage, crm_profile_url, ' +
      'docs_tracked, docs_outstanding, docs_outstanding_count, docs_oldest_requested_at, ' +
      'doc_notes, last_note_snippet, last_note_at' + HEALTH_COLUMNS,
    flowOrder: undefined, // default LOAN_FLOW_ORDER
    countLabel: 'active',
    empty: 'No active loans — add stages in FollowUpBoss.',
  },
  mpg: {
    view: 'v_mpg_contacts',
    columns: 'id, name, company, email, phone, last_touch_at, stage, crm_profile_url' + HEALTH_COLUMNS,
    flowOrder: MPG_LEAD_FLOW,
    countLabel: 'leads',
    empty: 'No MPG leads yet — add them in Zoho CRM.',
  },
}

// A small pick-one sheet: which tag was sent (Application/Estimate Sent holds
// Smart Lists 04 / 05), or why a lead is lost.
function PickSheet({ title, subtitle, note, options, onPick, onCancel }) {
  return (
    <Modal variant="sheet" label={title} onClose={onCancel} width="sm" style={{ borderTop: '3px solid var(--bay)' }}>
        <div className="text-ui font-bold">{title}</div>
        <div className="mt-0.5 text-caption text-muted">{subtitle}</div>
        {note && <div className="mt-2 text-caption font-semibold" style={{ color: 'var(--bay-gold)' }}>{note}</div>}
        <div className="mt-3 flex flex-col gap-2">
          {options.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => onPick(c.key)}
              className="min-h-[44px] rounded-lg border border-line2 text-body font-semibold hover:bg-hoverbg"
            >
              {c.label}
            </button>
          ))}
          <button type="button" onClick={onCancel} className="min-h-[40px] text-body text-muted">
            Cancel
          </button>
        </div>
    </Modal>
  )
}

export default function Pipeline({ biz }) {
  const cfg = PIPELINE[biz] || PIPELINE.bay
  // Same rules as Up Next, so a red card and an Up Next "Stuck" row agree.
  const { rules } = usePriorityQueue()
  const now = useNow(30_000)
  const [rows, setRows] = useState([])
  // The touch columns quiet is measured from (v_contact_touches). false when
  // that read failed: quiet is unknown then, not "never touched".
  const [touches, setTouches] = useState([])
  const [touchesOk, setTouchesOk] = useState(true)
  // Bayway's Arive loans, for the Closing columns.
  const [loans, setLoans] = useState([])
  // The Nurture list: the views show only Nurture leads while this is on.
  const [nurtureOnly, setNurtureOnly] = useState(false)
  const [loading, setLoading] = useState(!isDemoMode)
  const [error, setError] = useState(null)
  // Drag between stages: writes FUB tags (Bayway) or Zoho's Lead Status (MPG)
  // via crm-action set_stage (same as Quick Actions' Move stage). Touch
  // screens use Move stage instead.
  const flags = useWritebackFlags()
  const { role } = useAuth() || {}
  const canDrag = (biz === 'bay' || biz === 'mpg') && !isDemoMode && flags[biz] === true && role !== 'assistant'
  const [pending, setPending] = useState({})
  const [dragging, setDragging] = useState(null)
  const [over, setOver] = useState(null)
  const [choice, setChoice] = useState(null)
  // A move that leaves the lead with nothing scheduled offers a follow-up.
  // Held here, not in the card: the reload redraws the card in its new column.
  const [prompt, setPrompt] = useState(null)
  // A drop on the Lost zone: ask why before writing.
  const [lostAsk, setLostAsk] = useState(null)
  // { row, mode: 'credit_repair' | 'waiting' } (Release 1 #10)
  const [parkAsk, setParkAsk] = useState(null)
  // List / Board / By stage, remembered in this browser; sort and search
  // apply to every view (the board keeps its health order inside a column).
  const [view, setView] = useState(savedView)
  const [sort, setSort] = useState('urgent')
  const [temp, setTemp] = useState('all')
  const ratings = useLeadRatings()
  const forecast = useForecast()
  const [query, setQuery] = useState('')
  const pickView = (v) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // Private window or blocked storage: the choice lasts until reload.
    }
  }

  // quiet: refresh after a Quick Action without swapping the board for the
  // loading state (which would unmount the card that fired it).
  // Only the newest load may write: a slow refresh can't overwrite a newer
  // one, and a late Bayway answer can't land on the MPG board.
  const seq = useRef(0)
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (isDemoMode) return
    const my = ++seq.current
    if (!quiet) setLoading(true)
    setError(null)
    try {
      // The board rows carry no touch columns; v_contact_touches has them for
      // every contact. All three land together, so a card is never measured
      // from the stage date alone.
      const [{ data, error: err }, touch, loanRes] = await Promise.all([
        fetchAllSettled(() => {
          const q = supabase.from(cfg.view).select(cfg.columns).order('id')
          return biz === 'bay' ? q.eq('business_id', 'bay') : q
        }),
        fetchTouches(biz),
        // A failed loans read keeps the last loans, never the page.
        biz === 'bay' ? fetchLoans().catch((e) => ({ data: null, error: e })) : { data: [], error: null },
      ])
      if (my !== seq.current) return
      if (err) {
        setError(err.message)
        return
      }
      setRows(data || [])
      setTouches(touch.data || [])
      setTouchesOk(!touch.error)
      if (!loanRes.error) setLoans(loanRes.data || [])
    } catch (e) {
      if (my !== seq.current) return
      setError(friendlyError(e))
    } finally {
      if (my === seq.current) setLoading(false)
    }
  }, [biz, cfg.view, cfg.columns])

  useEffect(() => {
    load()
  }, [load])

  // New leads and finished calls show up without a reload while the board is open.
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === 'visible' && load({ quiet: true }), 60_000)
    return () => clearInterval(id)
  }, [load])

  const moveTo = async (row, targetKey, stage, { reason } = {}) => {
    setPending((p) => ({ ...p, [row.id]: stage }))
    const res = await invokeCrmAction(
      buildActionRequest({ action: 'set_stage', contactId: row.id, target: targetKey, reason }),
    )
    const book = biz === 'mpg' ? 'mpg' : 'bay'
    const summary = summarizeResult(res, book)
    const crm = CRM_NAME[book]
    const name = row.name || 'Lead'
    // The tag move is what matters; a failed Lost note still counts as moved.
    const moved = Array.isArray(res?.results) ? res.results.find((r) => r.step === 'set_stage') : null
    if (moved?.ok) {
      const done =
        targetKey === 'lost' ? `${name} marked Lost in ${crm}`
        : book === 'bay' && PARKED_LABEL[targetKey] ? `${name} tagged ${PARKED_LABEL[targetKey]} in ${crm}`
        : `${name} moved to ${stage} in ${crm}`
      showToast({ ...summary, text: summary.tone === 'ok' ? done : summary.text })
      if (needsNextStepPrompt(targetKey, row.open_task_count)) setPrompt(row)
      // Credit Repair asks when to check back (optional).
      if (book === 'bay' && targetKey === 'credit_repair') setParkAsk({ row, mode: 'credit_repair' })
      await load({ quiet: true })
    } else {
      showToast({ ...summary, retry: () => moveTo(row, targetKey, stage, { reason }) })
    }
    // Drop the override last: on success the reload already shows the new
    // stage; on failure the card snaps back to where it was.
    setPending((p) => {
      const next = { ...p }
      delete next[row.id]
      return next
    })
  }

  const drag = canDrag
    ? {
        draggingId: dragging,
        draggingStage: rows.find((r) => r.id === dragging)?.stage ?? null,
        over,
        onStart: (id) => setDragging(id),
        onEnd: () => {
          setDragging(null)
          setOver(null)
        },
        onOver: (stage) => setOver(stage),
        onDrop: (stage) => {
          const row = rows.find((r) => r.id === dragging)
          setDragging(null)
          setOver(null)
          if (!row || row.stage === stage || pending[row.id]) return
          const target = dropTargetFor(stage, biz === 'mpg' ? 'mpg' : 'bay')
          if (!target) return
          if (target.key) moveTo(row, target.key, stage)
          else setChoice({ row, stage, choices: target.choose })
        },
        onDropZone: (zone) => {
          const row = rows.find((r) => r.id === dragging)
          setDragging(null)
          setOver(null)
          if (row && zone.waiting) return setParkAsk({ row, mode: 'waiting' })
          if (!row || row.stage === zone.stage || pending[row.id]) return
          if (zone.needsReason) setLostAsk(row)
          else moveTo(row, zone.key, zone.stage)
        },
      }
    : null

  if (isDemoMode) {
    // The same rules as the live board where they apply without data:
    // Nurture is its own list, never a column (and demo has no Arive loans).
    const demo = biz === 'mpg' ? demoMpgLeads() : demoBayPipeline()
    const demoRows = demo.filter((r) => !/nurture/i.test(r.stage || ''))
    const demoFlow = (cfg.flowOrder || LOAN_FLOW_ORDER).filter((st) => !/nurture/i.test(st))
    return (
      <div>
        <BizHeader biz={biz} note={<span className="num text-caption text-muted">{demo.length} {cfg.countLabel} · demo</span>} />
        <Board columns={buildColumns(demoRows, demoFlow)} biz={biz} grouped={biz === 'bay'} />
      </div>
    )
  }

  // The draggable board shows every column, so empty stages take drops.
  // A lead on its way to Lost leaves the board at once.
  // Without the touch columns quiet is unknown: no limit applies, so no card
  // turns red and no column counts quiet.
  const healthRules = rules && !touchesOk ? { ...rules, quiet_days_by_stage: {}, quiet_days: null } : rules
  // Nurture is a list, not a column: off every view unless the Nurture
  // button is on, then the only thing shown.
  const NURTURE = 'Nurture / Credit Repair'
  const isNurture = (r) => /nurture/i.test(r.stage || '')
  const rated = withSignals(withRatings(rows, ratings), touches)
  // Pending moves first, so a lead dropped on Nurture leaves the view at once
  // (like Lost) instead of opening a Nurture column for itself.
  const current = withPendingMoves(rated.filter((r) => pending[r.id] !== 'Lost'), pending)
  const nurtureCount = current.filter(isNurture).length
  const visible = current.filter((r) => (nurtureOnly ? isNurture(r) : !isNurture(r)))
  const shown = filterByTemperature(filterRows(visible, query), temp)
  const extra = { lines: forecast.lines }
  const flow = (cfg.flowOrder || LOAN_FLOW_ORDER).filter((s) => !/nurture/i.test(s))
  // Bayway's Closing columns (Arive). One card per borrower: a contact whose
  // loan is there leaves the Sales OS columns of the board.
  const closing = biz === 'bay' && !nurtureOnly ? closingColumns(loans, now) : []
  // Loan cards borrow their contact's touch columns, stage_since and
  // crm_created_at for quiet (every rated row, matched ones included). A
  // contact who isn't a board row still has its touch row.
  const byId = new Map(rated.map((r) => [r.id, r]))
  const touchById = new Map(touches.map((t) => [t.id, t]))
  const contactOf = (k) => (k.contact_id ? byId.get(k.contact_id) || touchById.get(k.contact_id) || null : null)
  const closingShown = closing.map((c) => ({
    ...c,
    // Search matches the loan or its contact (the CRM's name, email, phone).
    // The temperature filter doesn't apply here on purpose: it rates leads,
    // not loans in process.
    cards: c.cards
      .map((k) => [{ ...contactOf(k), ...k }, contactOf(k)])
      .filter(([merged, contact]) => filterRows(contact ? [merged, contact] : [merged], query).length > 0)
      .map(([merged]) => merged),
  }))
  const columns = [
    ...buildColumns(withoutClosingContacts(shown, closing), nurtureOnly ? [NURTURE] : flow, {
      // While searching, empty columns would only be noise.
      showAllFlow: canDrag && !query.trim() && !nurtureOnly,
      sortCards: (cards) => sortByHealth(cards, healthRules, now),
    }),
    ...closingShown.filter((c) => !query.trim() || c.cards.length),
  ]
  const groups = buildColumns(shown, flow, { sortCards: (cards) => sortRows(cards, sort, healthRules, now, extra) })
  // The cards count the whole board, not the search.
  const kpis = pipelineKpis(visible, healthRules, biz, now)
  const nothingShown = shown.length === 0 && !(view === 'board' && closingShown.some((c) => c.cards.length))

  return (
    <div>
      <BizHeader
        biz={biz}
        note={
          !loading && !error && (
            <span className="num text-caption text-muted">
              {rows.length} {cfg.countLabel}
            </span>
          )
        }
      />

      {error && (
        <div className="mt-4 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-caption text-neg-ink">
          {error}
        </div>
      )}

      {loading && (
        // KPI tiles, the toolbar, then rows: the loaded page's outline.
        <Loading label="Loading pipeline">
          <SkeletonTiles className="mt-6" />
          <Bone className="mt-5 h-9 w-full max-w-lg rounded-lg" />
          <SkeletonRows rows={6} className="mt-5" />
        </Loading>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="mt-6 rounded-card border border-line bg-panel px-6 py-10 text-center text-ui text-muted">
          {cfg.empty}
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <>
          <KpiCards kpis={kpis} biz={biz} />
          <Toolbar view={view} onView={pickView} sort={sort} onSort={setSort} temp={temp} onTemp={setTemp} query={query} onQuery={setQuery} />
          {/* Stays while the list is open, so the way back never disappears. */}
          {(nurtureCount > 0 || nurtureOnly) && (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => setNurtureOnly((v) => !v)}
                className={`min-h-[34px] rounded-full border px-3.5 text-body font-semibold ${
                  nurtureOnly ? 'border-[color:var(--heading)] bg-[color:var(--heading)] text-white' : 'border-line2 bg-panel text-ink2 hover:bg-hoverbg'
                }`}
              >
                {nurtureOnly ? 'Back to the board' : `Nurture (${nurtureCount})`}
              </button>
            </div>
          )}
          {nothingShown ? (
            <div className="mt-5 rounded-card border border-line bg-panel px-6 py-10 text-center text-ui text-muted">
              {query.trim() ? `No leads match “${query.trim()}”.` : nurtureOnly ? 'No Nurture leads.' : 'No leads with that temperature.'}
            </div>
          ) : view === 'list' ? (
            <ListView key={`${sort}|${query}|${temp}|${nurtureOnly}`} rows={sortRows(shown, sort, healthRules, now, extra)} biz={biz} rules={healthRules} now={now} />
          ) : view === 'grouped' ? (
            <GroupedView key={`${sort}|${query}|${temp}|${nurtureOnly}`} columns={groups} biz={biz} rules={healthRules} now={now} />
          ) : (
            <Board
              columns={columns}
              biz={biz}
              grouped={biz === 'bay' && !nurtureOnly}
              onDone={() => load({ quiet: true })}
              onPrompt={setPrompt}
              drag={drag}
              rules={healthRules}
              now={now}
            />
          )}
        </>
      )}
      <DropZones drag={drag} biz={biz} />
      {choice && (
        <PickSheet
          title={choice.stage === 'Nurture / Credit Repair' ? 'Nurture or Credit Repair?' : 'Which was sent?'}
          subtitle={`${choice.row.name || 'This lead'} · ${choice.stage}`}
          options={choice.choices}
          onCancel={() => setChoice(null)}
          onPick={(key) => {
            const c = choice
            setChoice(null)
            moveTo(c.row, key, c.stage)
          }}
        />
      )}
      {parkAsk && <ParkSheet row={parkAsk.row} mode={parkAsk.mode} onClose={() => setParkAsk(null)} />}
      {lostAsk && (
        <PickSheet
          title="Why is this lead lost?"
          subtitle={`${lostAsk.name || 'This lead'} · leaves the board, tagged Lost in FollowUpBoss`}
          note={LOST_WARNING}
          options={LOST_REASONS.map((r) => ({ key: r, label: r }))}
          onCancel={() => setLostAsk(null)}
          onPick={(reason) => {
            const row = lostAsk
            setLostAsk(null)
            moveTo(row, 'lost', 'Lost', { reason })
          }}
        />
      )}
      {prompt && (
        <NextStepPrompt
          businessId="bay"
          contactId={prompt.id}
          contactName={prompt.name}
          onClose={() => setPrompt(null)}
          onDone={() => load({ quiet: true })}
        />
      )}
    </div>
  )
}
