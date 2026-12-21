// Parking a Bayway lead (Updog specs Release 1 #10), from the Pipeline:
// - mode 'credit_repair': after the move to Credit Repair, an optional
//   check-on date (30 / 60 / 90 days or a picked date) and note. Skip keeps
//   the move with no date.
// - mode 'waiting': a date they come back and why (lead_snoozes). The lead
//   keeps its stage; it leaves Up Next until the date and shows in Waiting.
import { useState } from 'react'
import { Sheet, quickActionTone, inputCls } from './QuickActions'
import Button from './ui/Button'
import { showToast } from './Toaster'
import { friendlyError } from '../lib/friendlyError'
import { localDateKey } from '../lib/crmActions'
import { CHECK_ON_DAYS, CHECK_ON_PRESETS, buildCheckOn, buildWaiting, checkOnIn, saveCheckOn, saveWaiting, shortDate } from '../lib/leadDetails'
import { refreshPriorityQueue } from '../lib/usePriorityQueue'

const pill = (on) => `min-h-[40px] rounded-full border px-4 text-body font-semibold ${on ? 'border-[color:var(--chrome)] bg-[color:var(--chrome)] text-white' : 'border-line2 bg-panel text-ink2 hover:bg-hoverbg'}`

export default function ParkSheet({ row, mode, onClose }) {
  const credit = mode === 'credit_repair'
  const [date, setDate] = useState(credit ? checkOnIn(CHECK_ON_DAYS) : checkOnIn(14))
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const first = String(row?.name || 'This lead').split(' ')[0]
  const tomorrow = localDateKey(new Date(Date.now() + 86_400_000))

  async function save() {
    setProblem(null)
    let rec
    try {
      rec = credit ? buildCheckOn(row.id, { date, note: text }) : buildWaiting(row.id, { date, reason: text })
    } catch (e) {
      setProblem(e.message)
      return
    }
    setBusy(true)
    try {
      if (credit) await saveCheckOn(rec)
      else await saveWaiting(rec)
    } catch (e) {
      setBusy(false)
      setProblem(friendlyError(e))
      return
    }
    showToast({ tone: 'ok', text: credit ? `Check on ${first} ${shortDate(date)}` : `${first} is waiting until ${shortDate(date)}` })
    window.dispatchEvent(new Event('today:changed'))
    if (!credit) void refreshPriorityQueue()
    onClose()
  }

  return (
    <Sheet
      title={credit ? 'When should you check back?' : 'Waiting until when?'}
      subtitle={`${row?.name || 'This lead'} · ${credit ? 'Credit Repair' : 'stays in its stage, off Up Next until then'}`}
      t={quickActionTone('bay')}
      onClose={busy ? () => {} : onClose}
    >
      <div className="flex flex-col gap-4">
        {credit && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Check on in">
            {CHECK_ON_PRESETS.map((n) => (
              <button key={n} type="button" aria-pressed={date === checkOnIn(n)} disabled={busy} onClick={() => setDate(checkOnIn(n))} className={pill(date === checkOnIn(n))}>
                {n} days
              </button>
            ))}
          </div>
        )}
        <label className="text-caption font-semibold text-muted">
          {credit ? 'Check on' : 'Back on'}
          <input type="date" aria-label={credit ? 'Check-on date' : 'Back on'} min={tomorrow} value={date} disabled={busy} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <label className="text-caption font-semibold text-muted">
          {credit ? 'Note (optional)' : 'Why are they waiting?'}
          <input
            aria-label={credit ? 'Note' : 'Reason'}
            value={text}
            maxLength={credit ? 500 : 2000}
            disabled={busy}
            placeholder={credit ? 'e.g. paying down two cards' : 'e.g. lease ends in March'}
            onChange={(e) => setText(e.target.value)}
            className={`${inputCls} mt-1`}
          />
        </label>
        {problem && <div role="alert" className="rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-body text-neg-ink">{problem}</div>}
        <div className="flex gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose} className="flex-1 rounded-full">
            {credit ? 'Skip' : 'Cancel'}
          </Button>
          <Button disabled={busy} onClick={save} className="flex-1 rounded-full">
            {busy ? 'Saving…' : credit ? 'Set check-on' : 'Save'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
