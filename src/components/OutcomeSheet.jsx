// How the call went: Talked, Voicemail, No answer, Bad number (outcomes.js).
// OutcomeForm is the body (PostCallHost and the Dialer embed it); OutcomeSheet
// wraps it in a sheet (the record page) and announces call:logged, so Today
// clears the row.
// One crm-action log_call writes the call, the follow-up and a New Lead's
// move to Attempted; then Where it stands is rewritten for this person.
// On the call cadence (onCadence, attempt 1-5) Voicemail and No answer keep
// the cadence's timing, and the fifth try without Talked parks the lead in
// Nurture (outcomes.js stopsAfter); onLogged gets the line to show for it.
// The assistant can't log calls: her outcome goes on the contact as a note,
// then the task is completed (assistantOutcomeRequests), and her button reads
// Done. Server refusals are shown as the server wrote them.
// Retries: the built requests are kept, so a retry after a network error
// sends the same client_action_id and crm-action dedupes. They are rebuilt
// only when the form changed and nothing has succeeded yet. A partial result
// (call logged, follow-up failed) stays on screen as a warning and is never
// resent; the follow-up is fixed from the page.
// After Talked he can rate the lead Hot, Warm or Cold (Bayway: with an
// optional estimated amount on Hot or Warm); it saves once the call is logged,
// never alongside it, since both write the lead's FUB tags. The note can be
// dictated. Both came over from the old log-call form (owner, 2026-12-15).
// person: { id, name, biz, stage, phone } (phone: what a Bad number flags)
import { useCallback, useEffect, useRef, useState } from 'react'
import { Sheet, quickActionTone, inputCls, callWasLogged, saveRatingWithToast } from './QuickActions'
import Button from './ui/Button'
import { CALL_OUTCOMES, TALKED_FOLLOW_UPS, outcomeRequest, assistantOutcomeRequests, stopsAfter, fiveTryLine } from '../lib/outcomes'
import { invokeCrmAction } from '../lib/writeback'
import { summarizeResult, localDateKey, callStageAdvance } from '../lib/crmActions'
import { agentUpdateText } from '../lib/afterCall'
import { useSmsHref } from '../lib/textStops'
import { refreshSummary } from '../lib/summaries'
import { flagBadNumber, shouldFlagBadNumber } from '../lib/badNumbers'
import { firstWord } from '../lib/names'
import { useAuth } from '../context/AuthContext'
import { announceCallLogged } from '../lib/callLogged'
import { TEMPERATURES, TEMP_LABEL } from '../lib/leadRatings'
import { speechSupported, useSpeech } from '../lib/useSpeech'
import { openSchedule } from './ScheduleHost'

const pill = (on) =>
  `min-h-[48px] rounded-full border px-4 text-body font-semibold ${on ? 'border-[color:var(--chrome)] bg-[color:var(--chrome)] text-white' : 'border-line2 bg-panel text-ink2 hover:bg-hoverbg'}`

// onLogged({ summary, stopped, line, outcome }): saved (summary.tone 'ok' or 'partial').
// stopped: this call ended the 5-try cadence; line: what to show for it.
// onClose: after a clean save (only if still mounted: a caller that moved on
// mid-save must not be closed twice), and from a partial result's Close button.
// onBusy(busy): so a wrapping sheet can ignore Escape while saving.
// noteSuffix: added under the note ("Texted: ..."). preset: an outcome key;
// the note takes focus so the form can be used straight from the keyboard.
// agent ({ name, phone }): a loan's buyer's agent, drafted the update.
export function OutcomeForm({ person, completeTaskId, onCadence = false, attempt = null, noteSuffix = '', preset = null, agent = null, onLogged, onClose, onBusy, children }) {
  const { role, userName } = useAuth() || {}
  const assistant = role === 'assistant'
  const smsHref = useSmsHref()
  const [outcome, setOutcome] = useState(preset)
  const [choice, setChoice] = useState('tomorrow')
  const [picked, setPicked] = useState('')
  const [note, setNote] = useState('')
  const [temperature, setTemperature] = useState(null)
  const [estAmount, setEstAmount] = useState('')
  const speech = useSpeech({ onFinal: (heard) => setNote((n) => (n.trim() ? `${n.trim()} ${heard}` : heard)) })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [stepsDone, setStepsDone] = useState(0)
  const [partial, setPartial] = useState(null)
  const doneSteps = useRef(0)
  const built = useRef(null) // { key, requests }
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])
  useEffect(() => {
    onBusy?.(busy)
  }, [busy, onBusy])

  const stops = (key) => !!key && !assistant && onCadence && stopsAfter({ outcome: key, attempt })
  const hint = (key) => {
    if (stops(key)) return 'Fifth try: moves to Nurture'
    if (onCadence && (key === 'voicemail' || key === 'no_answer')) return 'Next call attempt'
    return CALL_OUTCOMES.find((o) => o.key === key).hint
  }
  const advance = !assistant && callStageAdvance(person.biz, person.stage)

  const save = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    let sum = null
    try {
      const key = JSON.stringify({ outcome, note, choice, picked, assistant, noteSuffix })
      if (!built.current || (built.current.key !== key && doneSteps.current === 0)) {
        const fullNote = [note.trim(), noteSuffix].filter(Boolean).join('\n\n')
        const requests = assistant
          ? assistantOutcomeRequests({ outcome, note: fullNote, contactId: person.id, completeTaskId })
          : [
              outcomeRequest({
                outcome, contactId: person.id, name: person.name, biz: person.biz, stage: person.stage,
                note: fullNote, choice, picked: picked || undefined, completeTaskId, onCadence, attempt,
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
    // The rating goes after the call is logged (both write the FUB tags). Its
    // own failure toasts with Retry and never undoes the call.
    const temp = !assistant && outcome === 'talked' ? temperature : null
    if (temp && callWasLogged(sum)) {
      const typed = person.biz === 'bay' && (temp === 'hot' || temp === 'warm') && Number(estAmount) > 0
      try {
        await saveRatingWithToast({ contactId: person.id, businessId: person.biz, temperature: temp, estAmount: typed ? Number(estAmount) : undefined })
      } catch {
        // saveRatingWithToast already said so
      }
    }
    // Saved. What the caller does with it must not read as "not saved".
    // A clean Bad number flags the number so the dial lists skip it. A failed
    // flag is ignored on purpose: the call is logged, and the worst case is
    // the contact showing on the dial list again.
    if (shouldFlagBadNumber({ outcome, role, summary: sum })) void flagBadNumber(person.id, person.phone)
    refreshSummary(person.id, role)
    const stopped = stops(outcome)
    try {
      onLogged?.({ summary: sum, stopped, line: stopped ? fiveTryLine(person.name) : null, outcome })
    } catch {
      // the page's own handler failed; the call is still logged
    }
    // Meeting set (Release 1 #9): put the meeting on the calendar next.
    if (!assistant && outcome === 'meeting_set' && callWasLogged(sum)) {
      openSchedule({ businessId: person.biz, contactId: person.id, contactName: person.name })
    }
    if (!mounted.current) return
    if (sum?.tone === 'partial') setPartial(sum)
    else onClose?.()
  }

  const noTask = assistant && !completeTaskId
  const needsDate = !assistant && outcome === 'talked' && choice === 'pick' && !picked
  const locked = stepsDone > 0 || !!partial
  const agentText = !assistant && agent?.phone ? agentUpdateText({ agentName: agent.name, borrowerName: person.name, note, from: firstWord(userName) }) : null
  const agentHref = agentText && smsHref(agent.phone, agentText)

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Outcome">
        {CALL_OUTCOMES.map((o) => (
          <button key={o.key} type="button" aria-pressed={outcome === o.key} disabled={busy || locked} onClick={() => setOutcome(o.key)} className={pill(outcome === o.key)}>
            {o.label}
          </button>
        ))}
      </div>
      {outcome === 'meeting_set' && !assistant && <div data-meeting-hint className="text-body text-muted">Logs as a conversation (10 pts), then opens Schedule so you can book the meeting.</div>}
      {outcome && !assistant && outcome !== 'talked' && outcome !== 'meeting_set' && <div className="text-body text-muted">{hint(outcome)}</div>}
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
      {outcome === 'talked' && !assistant && (
        <div>
          <div className="mb-1.5 text-caption font-semibold text-muted">Temperature (optional)</div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Temperature">
            {TEMPERATURES.map((k) => (
              <button key={k} type="button" aria-pressed={temperature === k} disabled={busy || locked} onClick={() => setTemperature(temperature === k ? null : k)} className={pill(temperature === k)}>
                {TEMP_LABEL[k]}
              </button>
            ))}
          </div>
          {person.biz === 'bay' && (temperature === 'hot' || temperature === 'warm') && (
            <input
              aria-label="Estimated loan amount"
              inputMode="numeric"
              placeholder="Est. loan amount (optional)"
              maxLength={12}
              value={estAmount}
              disabled={busy || locked}
              onChange={(e) => setEstAmount(e.target.value.replace(/[^\d]/g, ''))}
              className={`${inputCls} mt-2`}
            />
          )}
        </div>
      )}
      {advance && !stops(outcome) && (
        <div data-stage-advance className="text-caption text-dim">
          Moves to {advance === 'attempted' ? 'Attempted' : 'Initial Lead Follow Up'} with the call
        </div>
      )}
      {outcome && (
        <div>
          <div className="flex items-center gap-2">
            <input
              autoFocus={!!preset}
              aria-label="Note"
              placeholder={speech.listening ? speech.interim || 'Listening' : 'One line about the call (optional)'}
              value={note}
              disabled={busy || locked}
              onChange={(e) => setNote(e.target.value)}
              className={`${inputCls} min-w-0 flex-1`}
            />
            {speechSupported() && (
              <button
                type="button"
                aria-label={speech.listening ? 'Stop dictating' : 'Dictate note'}
                disabled={busy || locked}
                onClick={() => (speech.listening ? speech.stop() : speech.start())}
                className="min-h-[40px] flex-none rounded-lg border border-line2 px-3 text-caption font-semibold text-[color:var(--text)]"
              >
                {speech.listening ? 'Stop' : 'Dictate'}
              </button>
            )}
          </div>
          {speech.error && <div className="mt-1 text-caption text-neg-ink">{speech.error}</div>}
        </div>
      )}
      {agentHref && (
        <div data-agent-text className="rounded-lg bg-panel2 px-3 py-2 text-body">
          <div className="text-muted">{agentText}</div>
          <a href={agentHref} className="mt-1.5 inline-block font-semibold text-[color:var(--chrome)]">
            Text {String(agent.name || 'the agent').split(' ')[0]} the update
          </a>
        </div>
      )}
      {children}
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
        <Button onClick={() => onClose?.()} className="w-full rounded-full">
          Close
        </Button>
      ) : (
        <Button onClick={save} disabled={!outcome || busy || noTask || needsDate} className="w-full rounded-full">
          {busy ? 'Saving…' : assistant ? 'Done' : 'Log call'}
        </Button>
      )}
    </div>
  )
}

export default function OutcomeSheet({ person, completeTaskId, onCadence, attempt, preset, onClose, onLogged }) {
  const busy = useRef(false)
  const onBusy = useCallback((b) => {
    busy.current = b
  }, [])
  const close = () => {
    if (!busy.current) onClose()
  }
  return (
    <Sheet title="How did the call go?" subtitle={person.name} t={quickActionTone(person.biz)} onClose={close}>
      <OutcomeForm
        person={person}
        completeTaskId={completeTaskId}
        onCadence={onCadence}
        attempt={attempt}
        preset={preset}
        onLogged={(res) => {
          onLogged?.(res)
          // The record page's calls reach Today. Only this sheet announces:
          // PostCallHost, the Dialer and Today use OutcomeForm and announce
          // (or finish) themselves.
          announceCallLogged(person.id, res?.line, res?.outcome)
        }}
        onClose={onClose}
        onBusy={onBusy}
      />
    </Sheet>
  )
}
