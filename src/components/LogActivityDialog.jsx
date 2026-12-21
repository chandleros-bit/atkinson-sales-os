// Log activity (Updog specs Release 1 #8, 04-screens/01-today.md): things that
// aren't calls or emails — face-to-face meetings, events, open houses, cards,
// social posts and DMs, workouts. Saves to activity_logs and shows the points
// as the kind is picked. Bayway only. Opened from + New via LogActivityHost.
import { useState } from 'react'
import Modal from './ui/Modal'
import Button from './ui/Button'
import { showToast } from './Toaster'
import { useSearch } from '../lib/useSearch'
import { LOG_KINDS, PLATFORMS, pointsPreview } from '../lib/points'
import { buildLog, saveActivityLog } from '../lib/activityLogs'
import { friendlyError } from '../lib/friendlyError'

const INPUT = 'w-full rounded-lg border border-line2 bg-panel px-3 py-2 text-lead sm:text-body text-[color:var(--text)]'
const LABEL = 'mb-1 block text-caption font-semibold text-muted'
const PILL = (on) => `min-h-[36px] rounded-full border px-3 text-body ${on ? 'border-[color:var(--text)] font-semibold' : 'border-line2 text-muted hover:bg-hoverbg'}`
const PLATFORM_LABEL = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok' }
const WORKOUTS = ['Running', 'Walking', 'Weights', 'Cycling', 'Yoga', 'Pickleball', 'Golf', 'Other']

// datetime-local wants "YYYY-MM-DDTHH:MM" in local time.
const localInput = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

function PersonPick({ value, onChange }) {
  const [q, setQ] = useState('')
  const { people, loading } = useSearch(q, 'bay')
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-line2 px-3 py-2">
        <span className="truncate text-body font-semibold">{value.name}</span>
        <button type="button" onClick={() => onChange(null)} className="text-body text-[color:var(--chrome)]">Change</button>
      </div>
    )
  }
  const bay = people.filter((p) => p.business_id === 'bay')
  return (
    <div>
      <input className={INPUT} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Bayway people" aria-label="Who" />
      <div className="mt-1 flex flex-col">
        {loading && <span className="px-2 py-1 text-caption text-muted">Searching…</span>}
        {bay.map((p) => (
          <button key={p.id} type="button" data-person-pick={p.id} onClick={() => onChange({ id: p.id, name: p.name })}
            className="flex min-h-[40px] items-center rounded-lg px-2 text-left text-body hover:bg-hoverbg">
            <span className="truncate font-semibold">{p.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export default function LogActivityDialog({ onClose }) {
  const [form, setForm] = useState({ kind: null, contact: null, when: localInput(new Date()), platform: null, workoutType: 'Running', durationBand: 30, note: '' })
  const [problem, setProblem] = useState(null)
  const [saving, setSaving] = useState(false)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const kind = LOG_KINDS.find((k) => k.key === form.kind)
  const pts = pointsPreview(form.kind, form.durationBand)

  async function save() {
    setProblem(null)
    let row
    try {
      row = buildLog({ ...form, occurredAt: new Date(form.when) })
    } catch (e) {
      setProblem(e.message)
      return
    }
    setSaving(true)
    try {
      await saveActivityLog(row)
      showToast({ tone: 'ok', text: `Logged · +${pts} pts` })
      onClose()
    } catch (e) {
      setProblem(friendlyError(e))
      setSaving(false)
    }
  }

  return (
    <Modal variant="sheet" label="Log activity" onClose={onClose}>
      <div className="sticky -top-5 z-10 -mx-5 -mt-5 mb-3 flex items-start justify-between gap-3 bg-panel px-5 pb-2 pt-5">
        <div className="text-ui font-bold">Log activity</div>
        <div className="flex items-center gap-2">
          {kind && <span data-points-preview className="num rounded-full bg-hoverbg px-2 py-0.5 text-caption font-semibold">+{pts} pts</span>}
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-lg text-muted transition-colors duration-fast hover:bg-hoverbg">✕</button>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <div role="radiogroup" aria-label="What did you do?" className="flex flex-wrap gap-2">
          {LOG_KINDS.map((k) => (
            <button key={k.key} type="button" role="radio" aria-checked={form.kind === k.key} data-kind={k.key}
              onClick={() => set('kind', k.key)} className={PILL(form.kind === k.key)}>
              {k.label}
            </button>
          ))}
        </div>

        {kind && kind.key !== 'workout' && kind.key !== 'social_post' && (
          <div>
            <span className={LABEL}>{kind.contact ? 'Who' : 'Who (optional)'}</span>
            <PersonPick value={form.contact} onChange={(c) => set('contact', c)} />
          </div>
        )}

        {kind?.key === 'social_post' && (
          <div role="radiogroup" aria-label="Platform" className="flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={form.platform === p} onClick={() => set('platform', p)} className={PILL(form.platform === p)}>
                {PLATFORM_LABEL[p]}
              </button>
            ))}
          </div>
        )}

        {kind?.key === 'workout' && (
          <div className="grid grid-cols-2 gap-3">
            <label className={LABEL}>
              Workout
              <select className={INPUT} value={form.workoutType} onChange={(e) => set('workoutType', e.target.value)}>
                {WORKOUTS.map((w) => <option key={w}>{w}</option>)}
              </select>
            </label>
            <label className={LABEL}>
              How long
              <select className={INPUT} value={form.durationBand} onChange={(e) => set('durationBand', Number(e.target.value))}>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min or more</option>
              </select>
            </label>
          </div>
        )}

        {kind && (
          <>
            <label className={LABEL}>
              When
              <input type="datetime-local" className={INPUT} value={form.when} onChange={(e) => set('when', e.target.value)} />
            </label>
            <label className={LABEL}>
              Note (optional)
              <input className={INPUT} value={form.note} maxLength={500} onChange={(e) => set('note', e.target.value)} />
            </label>
          </>
        )}
      </div>

      {problem && <div role="alert" className="mt-3 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-caption text-neg-ink">{problem}</div>}

      <div className="sticky -bottom-5 -mx-5 -mb-5 mt-4 flex gap-2 border-t border-line bg-panel px-5 pb-5 pt-3">
        <Button size="lg" disabled={saving || !kind} onClick={save} className="flex-1">
          {saving ? 'Saving…' : 'Log it'}
        </Button>
      </div>
    </Modal>
  )
}
