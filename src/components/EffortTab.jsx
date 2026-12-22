// Reports > Effort (Updog specs M2, 04-screens/12-goals-points.md): goals,
// points per day by type, the streak calendar and points by kind. Bayway only.
// The rules are in lib/effort.js; the points themselves in lib/points.js.
import { useMemo, useRef, useState } from 'react'
import { useBusiness } from '../context/BusinessContext'
import { usePoints } from '../lib/activityLogs'
import { useGoals } from '../lib/goalsData'
import { BUCKETS, DAILY_GOAL, centralDay, streakFor } from '../lib/points'
import { RANGES, chartScale, effortByKind, effortDays, effortSummary, streakWeeks } from '../lib/effort'
import { friendlyError } from '../lib/friendlyError'
import GoalsCard from './GoalsCard'

const fmt = (key, opts) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts })
const shortDay = (key) => fmt(key, { month: 'short', day: 'numeric' })
const longDay = (key) => fmt(key, { weekday: 'short', month: 'short', day: 'numeric' })
const PLOT = 180

function Stat({ label, value, note }) {
  return (
    <div className="cc-card p-4">
      <div className="text-caption text-muted">{label}</div>
      <div className="num mt-1 text-title font-semibold leading-none">{value}</div>
      {note && <div className="mt-1 text-caption text-dim">{note}</div>}
    </div>
  )
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {BUCKETS.map((b) => (
        <li key={b.key} className="flex items-center gap-1.5 text-caption text-muted">
          <span className="h-2.5 w-2.5 rounded-mark" style={{ background: b.color }} />{b.label}
        </li>
      ))}
    </ul>
  )
}

// Stacked bars, one a day. Pointing anywhere in a day's column (or moving with
// the arrow keys) reads that day out; the day table below holds the same numbers.
function PointsChart({ list }) {
  const [active, setActive] = useState(null)
  const plot = useRef(null)
  const { top, ticks } = chartScale(list)
  const n = list.length
  const y = (v) => (v / top) * PLOT
  const step = n <= 7 ? 1 : n <= 30 ? 7 : 21
  const gap = n > 30 ? 1 : 2
  const day = active == null ? null : list[active]
  const point = (e) => {
    const r = plot.current.getBoundingClientRect()
    setActive(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n))))
  }
  const key = (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!move) return
    e.preventDefault()
    setActive((i) => Math.min(n - 1, Math.max(0, (i ?? n - 1) + move)))
  }
  const center = day ? ((active + 0.5) / n) * 100 : 0
  return (
    <div className="flex">
      <div className="relative w-8 flex-none" style={{ height: PLOT }} aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} className="num absolute right-2 translate-y-1/2 text-micro text-dim" style={{ bottom: y(t) }}>{t}</span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div ref={plot} data-points-chart tabIndex={0} role="group"
          aria-label={`Points per day, last ${n} days. Use the left and right arrow keys to read each day.`}
          onPointerMove={point} onPointerDown={point} onPointerLeave={() => setActive(null)}
          onFocus={(e) => { if (e.target.matches(':focus-visible')) setActive((i) => i ?? n - 1) }} onBlur={() => setActive(null)} onKeyDown={key}
          className="relative" style={{ height: PLOT }}>
          {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-line" style={{ bottom: y(t) }} />)}
          <div className="absolute inset-0 flex items-end">
            {list.map((d, i) => {
              const parts = BUCKETS.filter((b) => d.buckets[b.key] > 0)
              return (
                <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col-reverse items-center"
                  style={{ padding: `0 ${gap / 2}px`, background: i === active ? 'var(--hover)' : undefined }}>
                  {parts.map((b, at) => (
                    <div key={b.key} data-bucket={b.key} className="w-full flex-none" style={{
                      height: y(d.buckets[b.key]), maxWidth: 24, background: b.color, boxSizing: 'border-box',
                      // The gap between types is cut out of the bar, so heights stay true.
                      borderTop: at < parts.length - 1 ? `${y(d.buckets[b.key]) < 6 ? 1 : 2}px solid var(--panel)` : undefined,
                      borderRadius: at === parts.length - 1 ? (n > 30 ? '2px 2px 0 0' : '4px 4px 0 0') : undefined,
                    }} />
                  ))}
                </div>
              )
            })}
          </div>
          <div className="pointer-events-none absolute inset-x-0" style={{ bottom: y(DAILY_GOAL), borderTop: '1.5px dashed var(--muted)' }}>
            <span className="absolute left-0 -translate-y-full rounded-mark bg-panel px-1 text-micro font-semibold text-muted">Goal {DAILY_GOAL}</span>
          </div>
          {day && (
            <div role="status" data-chart-tip className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg border border-line bg-panel p-3 shadow-float"
              style={center > 50 ? { right: `${100 - center + 3}%` } : { left: `${center + 3}%` }}>
              <div className="text-caption text-muted">{longDay(day.day)}{day.today ? ' (today)' : ''}</div>
              <div className="text-body"><span className="num font-semibold">{day.total}</span> points</div>
              {BUCKETS.map((b) => (
                <div key={b.key} className="mt-0.5 flex items-center gap-1.5 text-caption">
                  <span className="h-[3px] w-3 rounded-full" style={{ background: b.color }} />
                  <span className="num font-semibold">{day.buckets[b.key]}</span>
                  <span className="text-muted">{b.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="relative mt-1.5 h-4" aria-hidden="true">
          {list.map((d, i) => ((n - 1 - i) % step === 0 && (n <= 7 || i >= step / 3) ? (
            <span key={d.day} className={`absolute whitespace-nowrap text-micro text-dim ${n > 7 && i === n - 1 ? 'right-0' : '-translate-x-1/2'}`}
              style={n > 7 && i === n - 1 ? undefined : { left: `${((i + 0.5) / n) * 100}%` }}>
              {n <= 7 ? fmt(d.day, { weekday: 'short' }) : shortDay(d.day)}
            </span>
          ) : null))}
        </div>
      </div>
    </div>
  )
}

const CELL = {
  met: { label: `${DAILY_GOAL} or more`, style: { background: 'var(--bay)', color: 'var(--text)', fontWeight: 600 } },
  missed: { label: 'Below the goal', style: { boxShadow: 'inset 0 0 0 1px var(--line2)', color: 'var(--muted)' } },
  off: { label: 'Weekend or bank holiday', style: { background: 'var(--hover)', color: 'var(--dim)' } },
  today: { label: 'Today, still open', style: { border: '1.5px dashed var(--muted)', color: 'var(--text)' } },
}

function StreakCalendar({ list, streak }) {
  const weeks = streakWeeks(list)
  return (
    <section data-streak-calendar className="cc-card flex flex-col gap-3 p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lead font-semibold tracking-[-0.2px]">Streak calendar</h2>
        <span className="text-caption text-muted"><span className="num font-semibold text-[color:var(--text)]">{streak}</span> {streak === 1 ? 'workday' : 'workdays'} in a row now</span>
      </div>
      <table className="w-full max-w-[380px] table-fixed border-separate" style={{ borderSpacing: 3 }}>
        <thead><tr>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <th key={d} className="text-micro font-medium text-dim">{d}</th>)}</tr></thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w[0].day}>
              {w.map((c) => (c.state === 'blank' ? <td key={c.day} /> : (
                <td key={c.day} data-cell={c.state} title={`${longDay(c.day)}: ${c.total} points`} className="num h-7 rounded-md text-center text-micro" style={CELL[c.state].style}>
                  {Number(c.day.slice(8))}
                  <span className="sr-only"> {CELL[c.state].label}, {c.total} points</span>
                </td>
              )))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {Object.entries(CELL).map(([k, c]) => (
          <li key={k} className="flex items-center gap-1.5 text-caption text-muted"><span className="h-3 w-3 rounded-mark" style={c.style} />{c.label}</li>
        ))}
      </ul>
    </section>
  )
}

const TH = 'pb-2 text-caption font-medium text-muted'
function KindTable({ rows }) {
  const dot = Object.fromEntries(BUCKETS.map((b) => [b.key, b]))
  return (
    <section data-kinds className="cc-card flex flex-col gap-3 p-5">
      <h2 className="text-lead font-semibold tracking-[-0.2px]">Points by kind</h2>
      <table className="w-full text-body">
        <thead><tr><th className={`${TH} text-left`}>What</th><th className={`${TH} text-right`}>Times</th><th className={`${TH} text-right`}>Points</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-line">
              <td className="py-1.5">
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-mark" title={dot[r.bucket].label} style={{ background: dot[r.bucket].color }} />{r.label}
              </td>
              <td className="num py-1.5 text-right">{r.count}</td>
              <td className="num py-1.5 text-right font-semibold">{r.points.toLocaleString('en-US')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function DayTable({ list }) {
  return (
    <details className="text-body">
      <summary className="cursor-pointer text-caption font-semibold text-[color:var(--chrome)]">Show as a table</summary>
      <div className="mt-2 max-h-72 overflow-auto">
        <table className="w-full text-caption">
          <thead><tr><th className={`${TH} text-left`}>Day</th>{BUCKETS.map((b) => <th key={b.key} className={`${TH} text-right`}>{b.label}</th>)}<th className={`${TH} text-right`}>Total</th></tr></thead>
          <tbody>
            {list.slice().reverse().map((d) => (
              <tr key={d.day} className="border-t border-line">
                <td className="whitespace-nowrap py-1 pr-2">{longDay(d.day)}</td>
                {BUCKETS.map((b) => <td key={b.key} className="num py-1 text-right">{d.buckets[b.key]}</td>)}
                <td className="num py-1 text-right font-semibold">{d.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

function Effort() {
  const points = usePoints()
  const goals = useGoals(points)
  const [range, setRange] = useState(30)
  const today = centralDay(new Date())
  const list = useMemo(() => effortDays(points.days, today, range), [points.days, today, range])
  const kinds = useMemo(() => effortByKind(points, list[0].day), [points.activities, points.logs, list]) // eslint-disable-line react-hooks/exhaustive-deps
  if (points.loading) return <p className="mt-6 text-ui text-muted">Loading your effort…</p>
  if (points.error) return <p className="mt-6 text-ui text-muted">{friendlyError(points.error)}</p>
  if (!points.on) return <p className="mt-6 text-ui text-muted">Points are turned off.</p>
  const s = effortSummary(list)
  return (
    <div className="mt-6 flex flex-col gap-4">
      {goals.ready && <GoalsCard goals={goals.goals} loading={goals.loading} error={goals.error} wide />}
      <div role="group" aria-label="Range" className="flex gap-2">
        {RANGES.map((r) => (
          <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}
            className={`min-h-[36px] rounded-full border px-3 text-body ${range === r ? 'border-[color:var(--text)] font-semibold' : 'border-line2 text-muted hover:bg-hoverbg'}`}>
            {r} days
          </button>
        ))}
      </div>
      {!s.total ? (
        <p data-effort-empty className="cc-card p-5 text-body text-muted">Log calls and activities to see your effort here.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Points" value={s.total.toLocaleString('en-US')} note={`last ${range} days`} />
            <Stat label="Average workday" value={s.average ?? '—'} note="finished workdays" />
            <Stat label={`Days at ${DAILY_GOAL}`} value={s.atGoal} note={`last ${range} days`} />
            <Stat label="Best day" value={s.best.total} note={longDay(s.best.day)} />
          </div>
          <section className="cc-card flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lead font-semibold tracking-[-0.2px]">Points per day</h2>
              <Legend />
            </div>
            <PointsChart key={range} list={list} />
            <DayTable list={list} />
          </section>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <KindTable rows={kinds} />
            <StreakCalendar list={list} streak={streakFor(points.days, today)} />
          </div>
        </>
      )}
    </div>
  )
}

export default function EffortTab() {
  const { biz } = useBusiness()
  if (biz === 'mpg') return <p data-effort-locked className="mt-6 rounded-card border border-line bg-panel p-4 text-ui text-muted">Effort and points track Bayway work only. Switch to Bayway or All to see them.</p>
  return <Effort />
}
