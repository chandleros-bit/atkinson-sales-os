// Settings card: texting (Updog specs M6). Which milestones line up a text,
// texting hours, and the STOP list.
import { useEffect, useState } from 'react'
import Button from './ui/Button'
import { showToast } from './Toaster'
import { MILESTONES } from '../lib/statusUpdates'
import { EARLIEST, LATEST, MAX_WAITING, hourLabel, resolveTexting } from '../lib/textOutbox'
import { loadTexting, saveTexting } from '../lib/textOutboxData'
import { NOT_MIGRATED, setStop, useTextStops } from '../lib/textStops'
import { formatPhone } from '../lib/phone'
import { friendlyError } from '../lib/friendlyError'

const field = 'rounded-lg border border-line2 bg-panel px-2 py-1.5 text-body text-[color:var(--text)]'
const hours = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

export default function Texting() {
  const stops = useTextStops()
  const [form, setForm] = useState(() => resolveTexting(null))
  // Saving waits for the stored choices: saving over a failed load would erase them.
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [phone, setPhone] = useState('')
  useEffect(() => {
    let live = true
    loadTexting().then(
      (t) => { if (live) { setForm(t); setLoaded(true) } },
      (e) => live && setMsg(`Could not load texting settings: ${friendlyError(e)}`),
    )
    return () => { live = false }
  }, [])

  const run = async (work, done) => {
    setBusy(true)
    setMsg(null)
    try {
      const r = await work()
      showToast(r?.warning ? { tone: 'partial', text: `${done}, but ${r.warning}` } : { tone: 'ok', text: done })
      setBusy(false)
      return true
    } catch (e) {
      setMsg(`Not saved: ${friendlyError(e)}`)
      setBusy(false)
      return false
    }
  }
  const toggle = (key) => setForm((f) => ({ ...f, milestones: f.milestones.includes(key) ? f.milestones.filter((k) => k !== key) : [...f.milestones, key] }))
  const add = async () => {
    if (await run(() => setStop(true, { phone }), 'Added to the STOP list')) setPhone('')
  }

  return (
    <section data-texting className="mt-4 max-w-xl rounded-card border border-line bg-panel p-5 shadow-card">
      <h2 className="text-lead font-semibold">Texting</h2>
      <p className="mt-1 text-body text-muted">Texts wait in Today for you to send from your phone. Nothing sends by itself. Each waits 3 days, {MAX_WAITING} at most.</p>

      <fieldset className="mt-4">
        <legend className="text-body font-semibold">Text the borrower when a loan reaches</legend>
        <div className="mt-2 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          {MILESTONES.map((m) => (
            <label key={m.key} className="flex min-h-[36px] items-center gap-2 text-body">
              <input type="checkbox" checked={form.milestones.includes(m.key)} disabled={!loaded || busy} onChange={() => toggle(m.key)} />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-body">
        <span className="font-semibold">Texting hours</span>
        <select aria-label="Texts from" className={field} value={form.start} disabled={!loaded || busy} onChange={(e) => setForm((f) => ({ ...f, start: +e.target.value }))}>
          {hours(EARLIEST, form.end - 1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
        </select>
        to
        <select aria-label="Texts until" className={field} value={form.end} disabled={!loaded || busy} onChange={(e) => setForm((f) => ({ ...f, end: +e.target.value }))}>
          {hours(form.start + 1, LATEST).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
        </select>
        <span className="text-muted">their time</span>
      </div>
      <Button className="mt-4" disabled={!loaded || busy} onClick={() => run(() => saveTexting(form), 'Texting settings saved')}>Save texting</Button>

      <h3 className="mt-6 text-body font-semibold">STOP list</h3>
      <p className="mt-1 text-body text-muted">These numbers never get a text lined up, and Text buttons are off for them. You can also add someone from their page.</p>
      {stops.error ? (
        <p className="mt-2 text-caption text-neg-ink">Could not load the STOP list: {friendlyError(stops.error)}</p>
      ) : stops.loaded && !stops.ready ? (
        <p className="mt-2 text-caption text-muted">{NOT_MIGRATED}</p>
      ) : (
        <ul data-stop-list className="mt-2 flex flex-col">
          {stops.loaded && !stops.rows.length && <li className="py-2 text-body text-muted">No one yet.</li>}
          {stops.rows.map((r) => (
            <li key={r.phone_digits} className="flex items-center justify-between gap-3 border-b border-line py-2 text-body last:border-b-0">
              <span className="min-w-0 truncate">{[r.contacts?.name, formatPhone(r.phone_digits)].filter(Boolean).join(' · ')}</span>
              <button type="button" disabled={busy} aria-label={`Allow texts to ${r.contacts?.name || formatPhone(r.phone_digits)}`}
                onClick={() => run(() => setStop(false, { phone: r.phone_digits, contactId: r.contact_id }), 'Taken off the STOP list')}
                className="flex-none text-caption font-semibold text-muted hover:text-[color:var(--text)] disabled:opacity-50">Allow texts</button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex gap-2">
        <input aria-label="Phone number to stop texting" inputMode="tel" placeholder="(713) 555-0142" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && add()}
          className="min-w-0 flex-1 rounded-lg border border-line2 bg-panel px-3 py-2 text-body" />
        <Button variant="secondary" disabled={busy || !phone.trim()} onClick={add}>Add number</Button>
      </div>
      {msg && <p role="alert" className="mt-2 text-caption text-neg-ink">{msg}</p>}
    </section>
  )
}
