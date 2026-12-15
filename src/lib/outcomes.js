// The four call outcomes (spec 2026-12-10 Today, section 5; record page Done).
// Each becomes one crm-action log_call: the call, the follow-up task, and a
// New Lead's move to Attempted. Talked is logged as FUB's "Interested" (FUB
// allows six outcomes; Interested counts as a conversation). All four map to
// Zoho's Call_Result too, so MPG logs the same values. Pure.
import { buildActionRequest, callStageAdvance, defaultFollowUpTitle, localDateKey, offWeekend } from './crmActions'

export const CALL_OUTCOMES = [
  { key: 'talked', label: 'Talked', crm: 'Interested', hint: 'Pick the next follow-up' },
  { key: 'voicemail', label: 'Voicemail', crm: 'Left Message', hint: 'Try again in 2 days' },
  { key: 'no_answer', label: 'No answer', crm: 'No Answer', hint: 'Try again tomorrow' },
  { key: 'bad_number', label: 'Bad number', crm: 'Bad Number', hint: 'No follow-up' },
]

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

// role 'assistant': she can't log calls (crm-action refuses it), so Done only
// completes the task.
export function outcomeRequest({ outcome, contactId, name, biz, stage, note, choice, picked, completeTaskId, role, now = new Date() }) {
  if (role === 'assistant') {
    if (!completeTaskId) throw new Error('Pick the task to complete')
    return buildActionRequest({ action: 'complete_task', taskId: completeTaskId })
  }
  const o = CALL_OUTCOMES.find((x) => x.key === outcome)
  if (!o) throw new Error('Pick how the call went')
  if (!contactId) throw new Error('Missing contact')
  const due = followUpFor(outcome, { choice, picked, now })
  return buildActionRequest({
    action: 'log_call',
    contactId,
    outcome: o.crm,
    note,
    nextStep: due ? 'follow_up' : 'none',
    followUp: due ? { dueDate: due, title: defaultFollowUpTitle(name) } : undefined,
    noNextStepReason: due ? undefined : 'Bad number',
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
