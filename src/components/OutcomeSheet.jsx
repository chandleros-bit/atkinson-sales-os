// How the call went: Talked, Voicemail, No answer, Bad number (outcomes.js).
// One crm-action log_call writes the call, the follow-up and a New Lead's
// move to Attempted; then Where it stands is rewritten for this person.
// The assistant can't log calls: her outcome goes on the contact as a note,
// then the task is completed (assistantOutcomeRequests), and her button reads
// Done. Server refusals are shown as the server wrote them.
// Retries: the built requests are kept, so a retry after a network error
// sends the same client_action_id and crm-action dedupes. They are rebuilt
// only when the form changed and nothing has succeeded yet. A partial result
// (call logged, follow-up failed) stays on screen as a warning and is never
// resent; the follow-up is fixed from the page.
// person: { id, name, biz, stage }
import { useEffect, useRef, useState } from 'react'
import { Sheet, quickActionTone, inputCls } from './QuickActions'
import Button from './ui/Button'
import { CALL_OUTCOMES, TALKED_FOLLOW_UPS, outcomeRequest, assistantOutcomeRequests } from '../lib/outcomes'
import { invokeCrmAction } from '../lib/writeback'
import { summarizeResult, localDateKey } from '../lib/crmActions'
import { refreshSummary } from '../lib/summaries'
import { useAuth } from '../context/AuthContext'

const pill = (on) =>
  `min-h-[44px] rounded-full border px-4 text-body font-semibold ${on ? 'border-[color:var(--heading)] bg-[color:var(--heading)] text-white' : 'border-line2 bg-panel text-ink2 hover:bg-hoverbg'}`

export default function OutcomeSheet({ person, completeTaskId, onClose, onLogged }) {
  const role = useAuth()?.role
  const assistant = role === 'assistant'
  const [outcome, setOutcome] = useState(null)
  const [choice, setChoice] = useState('tomorrow')
  const [picked, setPicked] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [stepsDone, setStepsDone] = useState(0)
  const [partial, setPartial] = useState(null)
  const doneSteps = useRef(0)
  const built = useRef(null) // { key, requests }
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])

  const close = () => {
    if (!busy) onClose()
  }

  const save = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    let sum = null
    try {
      const key = JSON.stringify({ outcome, note, choice, picked, assistant })
      if (!built.current || (built.current.key !== key && doneSteps.current === 0)) {
        const requests = assistant
          ? assistantOutcomeRequests({ outcome, note, contactId: person.id, completeTaskId })
          : [
              outcomeRequest({
                outcome, contactId: person.id, name: person.name, biz: person.biz, stage: person.stage,
                note, choice, picked: picked || undefined, completeTaskId,
              }),
            ]
        built.current = { key, requests }
      }
      const { requests } = built.current
      for (let i = doneSteps.current; i < requests.length; i++) {
        const res = await invokeCrmAction(requests[i])
        const s = summarizeResult(res, person.biz)
        if (s.tone === 'error') {
          if (mounted.current) setError(s.text)
          return
        }
        doneSteps.current = i + 1
        if (mounted.current) setStepsDone(i + 1)
        sum = s
        if (s.tone === 'partial') break
      }
    } catch (e) {
      if (mounted.current) setError(e.message)
      return
    } finally {
      if (mounted.current) setBusy(false)
    }
    // Saved. What the caller does with it must not read as "not saved".
    refreshSummary(person.id, role)
    try {
      onLogged?.(sum)
    } catch {
      // the page's own handler failed; the call is still logged
    }
    if (sum?.tone === 'partial') {
      if (mounted.current) setPartial(sum)
    } else {
      onClose()
    }
  }

  const noTask = assistant && !completeTaskId
  const needsDate = !assistant && outcome === 'talked' && choice === 'pick' && !picked
  const locked = stepsDone > 0 || !!partial

  return (
    <Sheet title="How did the call go?" subtitle={person.name} t={quickActionTone(person.biz)} onClose={close}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Outcome">
          {CALL_OUTCOMES.map((o) => (
            <button key={o.key} type="button" aria-pressed={outcome === o.key} disabled={busy || locked} onClick={() => setOutcome(o.key)} className={pill(outcome === o.key)}>
              {o.label}
            </button>
          ))}
        </div>
        {outcome && !assistant && outcome !== 'talked' && (
          <div className="text-body text-muted">{CALL_OUTCOMES.find((o) => o.key === outcome).hint}</div>
        )}
        {outcome === 'talked' && !assistant && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Follow up">
            {TALKED_FOLLOW_UPS.map((f) => (
              <button key={f.key} type="button" aria-pressed={choice === f.key} disabled={busy || locked} onClick={() => setChoice(f.key)} className={pill(choice === f.key)}>
                {f.label}
              </button>
            ))}
            {choice === 'pick' && (
              <input type="date" aria-label="Follow-up date" min={localDateKey(new Date())} value={picked} disabled={busy || locked} onChange={(e) => setPicked(e.target.value)} className={inputCls} />
            )}
          </div>
        )}
        {outcome && (
          <input aria-label="Note" placeholder="One line about the call (optional)" value={note} disabled={busy || locked} onChange={(e) => setNote(e.target.value)} className={inputCls} />
        )}
        {noTask && <div className="text-body text-muted">No task to complete here, so there is nothing to mark done.</div>}
        {assistant && stepsDone > 0 && !partial && <div className="text-body text-muted">Note saved. Tap Done to finish the task.</div>}
        {partial && (
          <div role="alert" className="rounded-lg border px-3 py-2 text-body" style={{ borderColor: 'var(--warn-line)', background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>
            {partial.text}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-body text-neg-ink">
            {error}
          </div>
        )}
        {partial ? (
          <Button onClick={onClose} className="w-full rounded-full">
            Close
          </Button>
        ) : (
          <Button onClick={save} disabled={!outcome || busy || noTask || needsDate} className="w-full rounded-full">
            {busy ? 'Saving…' : assistant ? 'Done' : 'Log call'}
          </Button>
        )}
      </div>
    </Sheet>
  )
}
