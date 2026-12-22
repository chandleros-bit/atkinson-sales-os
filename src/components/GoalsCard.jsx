// Goals as rings (Updog specs M2): the Home card shows the first three, and
// Reports > Effort shows them all. A ring opens its goal to edit or remove.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Button from './ui/Button'
import GoalSheet from './GoalSheet'
import { cadenceOf, metricOf } from '../lib/goals'
import { compactCurrency } from '../lib/overviewCards'
import { isDemoMode } from '../lib/supabase'

const R = 26
const C = 2 * Math.PI * R
const STATUS = {
  hit: { word: 'Done', ink: 'var(--pos-ink)' },
  pace: { word: 'On pace', ink: 'var(--pos-ink)' },
  behind: { word: 'Behind pace', ink: 'var(--warn-ink)' },
}
export const goalNumber = (n, unit) => (unit === 'currency' ? compactCurrency(n) : Math.round(n).toLocaleString('en-US'))

// "10 a workday to get there", or just what's left: a day's goal, and loans,
// which don't come in evenly.
export function goalHint(g) {
  if (g.waiting) return 'Waiting for these dates from Arive'
  if (g.status === 'hit') return null
  if (g.cadence === 'daily' || metricOf(g.metric)?.source !== 'activity') return `${goalNumber(g.target - g.done, g.unit)} to go`
  return `${goalNumber(g.perDay, g.unit)} a workday to get there`
}

function GoalRing({ goal, onEdit }) {
  const s = goal.waiting ? null : STATUS[goal.status]
  const now = cadenceOf(goal.cadence).now
  const text = `${goalNumber(goal.done, goal.unit)} of ${goalNumber(goal.target, goal.unit)}`
  const hint = goalHint(goal)
  return (
    <button type="button" data-goal={goal.metric} onClick={onEdit} disabled={!onEdit}
      aria-label={`${goal.label} ${now}: ${text}${s ? `, ${s.word.toLowerCase()}` : ''}. Edit goal`}
      className="flex min-w-0 items-center gap-3 rounded-lg p-1 text-left enabled:hover:bg-hoverbg">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="flex-none">
        <circle cx="32" cy="32" r={R} fill="none" stroke="var(--line)" strokeWidth="7" />
        {goal.pct > 0 && (
          <circle cx="32" cy="32" r={R} fill="none" stroke="var(--bay)" strokeWidth="7"
            strokeDasharray={`${(goal.pct / 100) * C} ${C}`} transform="rotate(-90 32 32)" />
        )}
        <text x="32" y="36" textAnchor="middle" className="num" style={{ font: '600 13px var(--font-sans, inherit)', fill: 'var(--text)' }}>{goal.pct}%</text>
      </svg>
      <span className="min-w-0">
        <span className="block truncate text-body font-semibold">{goal.label}</span>
        <span className="block text-caption text-muted"><span className="num">{text}</span> {now}</span>
        <span className="block text-caption">
          {s && <span className="font-semibold" style={{ color: s.ink }}>{s.word}</span>}
          {hint && <span className="text-muted">{s ? ' · ' : ''}{hint}</span>}
        </span>
      </span>
    </button>
  )
}

export default function GoalsCard({ goals, loading, error, mpgOnly = false, limit = null, wide = false }) {
  const [editing, setEditing] = useState(null) // null | 'new' | a goal
  const shown = limit ? goals.slice(0, limit) : goals
  const canEdit = !isDemoMode
  return (
    <section data-goals className="cc-card flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lead font-semibold tracking-[-0.2px]">Goals</h2>
        {!mpgOnly && !loading && !error && canEdit && goals.length > 0 && (
          <button type="button" onClick={() => setEditing('new')} className="text-body font-semibold text-[color:var(--chrome)] hover:underline">+ Goal</button>
        )}
      </div>
      {mpgOnly ? <p className="text-body text-muted">Goals track Bayway work only.</p>
        : loading ? <p className="text-body text-muted">Loading…</p>
        : error ? <p className="text-body text-muted">Couldn&apos;t load your goals.</p>
        : !goals.length ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-body text-muted">Pick a number to hit each day, week or month, like 60 calls a week.</p>
            {canEdit && <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>Set a goal</Button>}
          </div>
        ) : (
          <div className={wide ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'flex flex-col gap-2'}>
            {shown.map((g) => <GoalRing key={g.id} goal={g} onEdit={canEdit ? () => setEditing(g) : null} />)}
          </div>
        )}
      {!mpgOnly && goals.length > shown.length && (
        <Link to="/reports?tab=effort" className="text-body font-semibold text-[color:var(--chrome)] hover:underline">All {goals.length} →</Link>
      )}
      {editing && <GoalSheet goal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  )
}
