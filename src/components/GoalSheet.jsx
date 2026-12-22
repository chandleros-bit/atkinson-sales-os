// Add, change or remove a goal (Updog specs M2). Opened from GoalsCard.
import { useState } from 'react'
import Modal from './ui/Modal'
import Button from './ui/Button'
import { showToast } from './Toaster'
import { CADENCES, GOAL_METRICS, buildGoal, cadenceOf, metricOf } from '../lib/goals'
import { archiveGoal, saveGoal } from '../lib/goalsData'
import { friendlyError } from '../lib/friendlyError'

const INPUT = 'w-full rounded-lg border border-line2 bg-panel px-3 py-2 text-lead sm:text-body text-[color:var(--text)]'
const LABEL = 'mb-1 block text-caption font-semibold text-muted'
const PILL = (on) => `min-h-[36px] rounded-full border px-3 text-body ${on ? 'border-[color:var(--text)] font-semibold' : 'border-line2 text-muted hover:bg-hoverbg'}`
const GROUPS = [
  { label: 'Your work', keys: (m) => m.source === 'activity' },
  { label: 'Loans', keys: (m) => m.source !== 'activity' },
]

export default function GoalSheet({ goal, onClose }) {
  const [form, setForm] = useState(goal
    ? { metric: goal.metric, cadence: goal.cadence, target: String(goal.target) }
    : { metric: 'calls', cadence: 'weekly', target: String(metricOf('calls').suggest.weekly) })
  // Until a target is typed, it follows the usual number for what's picked.
  const [typed, setTyped] = useState(!!goal)
  const [problem, setProblem] = useState(null)
  const [saving, setSaving] = useState(false)
  const metric = metricOf(form.metric)
  const pick = (patch) => setForm((f) => {
    const next = { ...f, ...patch }
    return typed ? next : { ...next, target: String(metricOf(next.metric).suggest[next.cadence]) }
  })

  async function run(work, done) {
    setProblem(null)
    setSaving(true)
    try {
      await work()
      showToast({ tone: 'ok', text: done })
      onClose()
    } catch (e) {
      setProblem(friendlyError(e))
      setSaving(false)
    }
  }

  function save(e) {
    e.preventDefault()
    let row
    try {
      row = buildGoal(form)
    } catch (err) {
      setProblem(err.message)
      return
    }
    run(() => saveGoal(row, goal?.id), 'Goal saved')
  }

  return (
    <Modal variant="sheet" label={goal ? 'Edit goal' : 'New goal'} onClose={onClose} dismissible={!saving}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <h2 className="text-lead font-semibold">{goal ? 'Edit goal' : 'New goal'}</h2>
        <label>
          <span className={LABEL}>What to count</span>
          <select className={INPUT} value={form.metric} onChange={(e) => pick({ metric: e.target.value })}>
            {GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {GOAL_METRICS.filter(g.keys).map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </optgroup>
            ))}
          </select>
          {metric.source !== 'activity' && <span className="mt-1 block text-caption text-muted">Counts from the dates in your Arive imports.</span>}
        </label>
        <div>
          <span className={LABEL}>How often</span>
          <div role="group" aria-label="How often" className="flex flex-wrap gap-2">
            {CADENCES.map((c) => (
              <button key={c.key} type="button" aria-pressed={form.cadence === c.key} onClick={() => pick({ cadence: c.key })} className={PILL(form.cadence === c.key)}>{c.label}</button>
            ))}
          </div>
        </div>
        <label>
          <span className={LABEL}>Target {cadenceOf(form.cadence).per}{metric.unit === 'currency' ? ' ($)' : ''}</span>
          <input className={INPUT} inputMode="numeric" value={form.target}
            onChange={(e) => { setTyped(true); setForm((f) => ({ ...f, target: e.target.value })) }} />
        </label>
        {problem && <p role="alert" className="rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-caption text-neg-ink">{problem}</p>}
        <div className="flex items-center gap-2">
          {goal && <Button variant="ghost" disabled={saving} onClick={() => run(() => archiveGoal(goal.id), 'Goal removed')}>Remove</Button>}
          <span className="flex-1" />
          <Button variant="secondary" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save goal'}</Button>
        </div>
      </form>
    </Modal>
  )
}
