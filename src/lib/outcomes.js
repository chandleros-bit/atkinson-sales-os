// The four call outcomes (spec 2026-12-10 Today, section 5; record page Done).
// Each becomes one crm-action log_call: the call, the follow-up task, and a
// New Lead's move to Attempted. Talked is logged as FUB's "Interested" (FUB
// allows six outcomes; Interested counts as a conversation). All four map to
// Zoho's Call_Result too, so MPG logs the same values. Pure.
import { PARK_REASON, buildActionRequest, callStageAdvance, defaultFollowUpTitle, localDateKey, offWeekend } from './crmActions'
import { firstWord } from './names'
import { ATTEMPTS } from './dialList'

export const CALL_OUTCOMES = [
  { key: 'talked', label: 'Talked', crm: 'Interested', hint: 'Pick the next follow-up' },
  { key: 'voicemail', label: 'Voicemail', crm: 'Left Message', hint: 'No follow-up task' },
  { key: 'no_answer', label: 'No answer', crm: 'No Answer', hint: 'No follow-up task' },
  { key: 'bad_number', label: 'Bad number', crm: 'Bad Number', hint: 'No follow-up' },
  // Release 1 #9: FUB has no Meeting set outcome, so it logs as Interested
  // with the note starting "Meeting set" (points.js scores that 10).
  { key: 'meeting_set', label: 'Meeting set', crm: 'Interested', hint: 'Logged as a conversation, 10 pts' },
]
export const MEETING_SET_NOTE = 'Meeting set'

export const TALKED_FOLLOW_UPS = [
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'in3', label: '3 days' },
  { key: 'week', label: '1 week' },
  { key: 'pick', label: 'Pick a date' },
]

const addDays = (d, n) => {
  const out = new Date(d)
  out.setDate(out.getDate() + n)
  return out
}

// YYYY-MM-DD, or null for no follow-up. A date that lands on a Saturday or
// Sunday moves to Monday (owner, 2026-12-14); a date he picked stays as picked.
export function followUpFor(outcome, { choice = 'tomorrow', picked, now = new Date() } = {}) {
  if (outcome === 'bad_number') return null
  if (outcome === 'voicemail') return offWeekend(addDays(now, 2))
  if (outcome === 'no_answer' || choice === 'tomorrow') return offWeekend(addDays(now, 1))
  if (choice === 'in3') return offWeekend(addDays(now, 3))
  if (choice === 'week') return offWeekend(addDays(now, 7))
  if (choice === 'pick') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(picked || '')
    const d = m && new Date(+m[1], +m[2] - 1, +m[3])
    const real = d && localDateKey(d) === picked
    if (!real || picked < localDateKey(now)) throw new Error('Pick a date from today on')
    return picked
  }
  throw new Error(`Unknown follow-up preset: ${choice}`)
}

// The 5-try stop (spec 2026-12-10 Today, section 5): after 5 logged attempts
// with no Talked, the lead leaves the queue for Nurture (Bayway tag, MPG
// Zoho status), through the existing "Moving to Nurture" no-next-step path.
// Bad number on the fifth try parks too: the stop wins. The count is the
// cadence's own length (dialList ATTEMPTS).
export const FIVE_TRIES = ATTEMPTS
// Whether logging this outcome on this attempt ends the cadence. Callers pass
// attempt only for a lead on the cadence; outcomeRequest also checks onCadence.
// A conversation (Talked or Meeting set) never ends the cadence.
const TALKED = new Set(['talked', 'meeting_set'])
export const stopsAfter = ({ outcome, attempt }) => attempt != null && attempt >= FIVE_TRIES && !TALKED.has(outcome)
export const fiveTryLine = (name) => `${firstWord(name) || 'Lead'} moved to nurture after ${FIVE_TRIES} tries.`

// role 'assistant': she can't log calls (crm-action refuses it), so Done only
// completes the task.
// onCadence: the lead is on the new-lead call cadence; attempt: the attempt
// this call is (1-5). On the cadence, Voicemail and No answer keep the
// cadence's own timing instead of a follow-up task. Off it, they log the call
// and make no follow-up task at all (owner, 2026-12-15).
export function outcomeRequest({ outcome, contactId, name, biz, stage, note, choice, picked, completeTaskId, role, onCadence = false, attempt = null, now = new Date() }) {
  if (role === 'assistant') {
    if (!completeTaskId) throw new Error('Pick the task to complete')
    return buildActionRequest({ action: 'complete_task', taskId: completeTaskId })
  }
  const o = CALL_OUTCOMES.find((x) => x.key === outcome)
  if (!o) throw new Error('Pick how the call went')
  if (!contactId) throw new Error('Missing contact')
  const stop = onCadence && stopsAfter({ outcome, attempt })
  const missed = outcome === 'voicemail' || outcome === 'no_answer'
  const cadence = !stop && onCadence && missed
  // Meeting set: the meeting itself is the next step (booked right after), so no follow-up task.
  const met = outcome === 'meeting_set'
  const due = stop || missed || met ? null : followUpFor(outcome, { choice, picked, now })
  return buildActionRequest({
    action: 'log_call',
    contactId,
    outcome: o.crm,
    note: outcome === 'meeting_set' ? [MEETING_SET_NOTE, String(note ?? '').trim()].filter(Boolean).join(': ') : note,
    nextStep: cadence ? 'cadence' : due ? 'follow_up' : 'none',
    followUp: due ? { dueDate: due, title: defaultFollowUpTitle(name) } : undefined,
    noNextStepReason: stop ? PARK_REASON : due || cadence ? undefined : missed || met ? 'Other' : 'Bad number',
    completeTaskId,
    setStage: callStageAdvance(biz, stage) || undefined,
  })
}

// The assistant can't log calls, but the outcome must not be lost: it goes on
// the contact as a note ("Voicemail: left a message"), then the task is
// completed. Returns the requests to send, in order.
export function assistantOutcomeRequests({ outcome, note, contactId, completeTaskId }) {
  if (!contactId && !completeTaskId) throw new Error('Missing contact')
  const requests = []
  if (contactId) {
    const o = CALL_OUTCOMES.find((x) => x.key === outcome)
    if (!o) throw new Error('Pick how the call went')
    const text = typeof note === 'string' ? note.trim() : ''
    requests.push(buildActionRequest({ action: 'add_note', contactId, body: text ? `${o.label}: ${text}` : o.label }))
  }
  if (completeTaskId) requests.push(buildActionRequest({ action: 'complete_task', taskId: completeTaskId }))
  return requests
}
