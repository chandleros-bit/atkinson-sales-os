import { describe, it, expect } from 'vitest'
import {
  OUTCOMES,
  followUpDate,
  offWeekend,
  defaultNextStep,
  needsNextStepPrompt,
  callStageAdvance,
  NO_NEXT_STEP_REASONS,
  LOST_REASONS,
  newLeadProblem,
  defaultDurationMin,
  defaultFollowUpTitle,
  endOfTodayIso,
  buildActionRequest,
  retryRequestFor,
  isConversation,
  summarizeResult,
  summarizeWriteback,
} from './crmActions'

// 2026-10-16 is a Friday.
const at = (iso) => new Date(iso)

describe('offWeekend', () => {
  it('moves Saturday and Sunday to Monday, leaves weekdays alone', () => {
    expect(offWeekend(at('2026-10-17T10:00:00'))).toBe('2026-10-19') // Sat -> Mon
    expect(offWeekend(at('2026-10-18T10:00:00'))).toBe('2026-10-19') // Sun -> Mon
    expect(offWeekend(at('2026-10-16T10:00:00'))).toBe('2026-10-16') // Fri stays
    expect(offWeekend(at('2026-10-19T23:30:00'))).toBe('2026-10-19') // Mon late stays
  })
})

describe('followUpDate', () => {
  it('returns today for "today", weekend included', () => {
    expect(followUpDate('today', at('2026-10-14T10:00:00'))).toBe('2026-10-14')
    expect(followUpDate('today', at('2026-10-17T10:00:00'))).toBe('2026-10-17') // Sat stays Sat
    expect(followUpDate('today', at('2026-10-14T23:30:00'))).toBe('2026-10-14')
  })
  it('moves "tomorrow" past the weekend', () => {
    expect(followUpDate('tomorrow', at('2026-10-14T10:00:00'))).toBe('2026-10-15') // Wed -> Thu
    expect(followUpDate('tomorrow', at('2026-10-16T10:00:00'))).toBe('2026-10-19') // Fri -> Mon
    expect(followUpDate('tomorrow', at('2026-10-17T10:00:00'))).toBe('2026-10-19') // Sat -> Mon
    expect(followUpDate('tomorrow', at('2026-10-18T10:00:00'))).toBe('2026-10-19') // Sun -> Mon
  })
  it('adds three days for "in3"', () => {
    expect(followUpDate('in3', at('2026-10-14T10:00:00'))).toBe('2026-10-17')
  })
  it('returns the next Monday, a full week out on a Monday', () => {
    expect(followUpDate('nextMonday', at('2026-10-14T10:00:00'))).toBe('2026-10-19')
    expect(followUpDate('nextMonday', at('2026-10-19T10:00:00'))).toBe('2026-10-26')
    expect(followUpDate('nextMonday', at('2026-10-18T10:00:00'))).toBe('2026-10-19')
  })
  it('passes a picked date through and requires one', () => {
    expect(followUpDate('pick', at('2026-10-14T10:00:00'), '2026-11-02')).toBe('2026-11-02')
    expect(() => followUpDate('pick', at('2026-10-14T10:00:00'))).toThrow()
  })
  it('uses the local date, not UTC, late in the evening', () => {
    expect(followUpDate('tomorrow', at('2026-10-14T23:30:00'))).toBe('2026-10-15')
  })
  it('rejects an unknown preset', () => {
    expect(() => followUpDate('someday', new Date())).toThrow()
  })
})

describe('outcome defaults', () => {
  it('lists FUB\'s six outcomes', () => {
    expect(OUTCOMES).toEqual(['Interested', 'Not Interested', 'Left Message', 'No Answer', 'Busy', 'Bad Number'])
  })
  it('defaults to a follow-up for Interested and non-connects worth retrying', () => {
    expect(OUTCOMES.filter((o) => defaultNextStep(o) === 'follow_up')).toEqual(['Interested', 'Left Message', 'No Answer', 'Busy'])
  })
  it('prefers the task already on the books, and preselects nothing for dead ends', () => {
    expect(defaultNextStep('Left Message', true)).toBe('scheduled')
    expect(defaultNextStep('Not Interested', true)).toBeNull()
    expect(defaultNextStep('Bad Number')).toBeNull()
  })
  it('on the call cadence, an unanswered call goes to the next attempt, no task', () => {
    for (const o of ['Left Message', 'No Answer', 'Busy']) {
      expect(defaultNextStep(o, false, true)).toBe('cadence')
      expect(defaultNextStep(o, true, true)).toBe('cadence')
    }
    // A conversation takes the lead off the cadence: follow up as usual.
    expect(defaultNextStep('Interested', false, true)).toBe('follow_up')
    expect(defaultNextStep('Bad Number', false, true)).toBeNull()
  })
  it('a cadence next step writes no follow-up task', () => {
    const { payload } = buildActionRequest({ action: 'log_call', contactId: 'c1', outcome: 'No Answer', durationMin: 1, nextStep: 'cadence' })
    expect(payload.next_step).toBe('cadence')
    expect(payload.follow_up).toBeUndefined()
  })
  it('prefills 5 minutes for a conversation and 1 otherwise', () => {
    expect(defaultDurationMin('Interested')).toBe(5)
    expect(defaultDurationMin('Not Interested')).toBe(5)
    expect(defaultDurationMin('Left Message')).toBe(1)
    expect(defaultDurationMin('Bad Number')).toBe(1)
  })
})

describe('defaultFollowUpTitle', () => {
  it('uses the first name', () => {
    expect(defaultFollowUpTitle('Jessica Chen')).toBe('Follow up: Jessica')
    expect(defaultFollowUpTitle('  ')).toBe('Follow up')
    expect(defaultFollowUpTitle(null)).toBe('Follow up')
  })
})

describe('endOfTodayIso', () => {
  it('is 23:59:59.999 local time today', () => {
    const iso = endOfTodayIso(at('2026-10-14T10:00:00'))
    const d = new Date(iso)
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 9, 14, 23, 59])
  })
})

describe('buildActionRequest', () => {
  const contactId = '11111111-1111-4111-8111-111111111111'

  it('builds a full log_call request with a fresh id each time', () => {
    const form = {
      action: 'log_call',
      contactId,
      outcome: 'Left Message',
      note: '  call back after 3 ',
      durationMin: 1,
      nextStep: 'follow_up',
      followUp: { dueDate: '2026-10-19', title: 'Follow up: Jessica', type: 'Follow Up' },
      completeTaskId: 'task-1',
    }
    const a = buildActionRequest(form)
    const b = buildActionRequest(form)
    expect(a.client_action_id).toMatch(/^[0-9a-f-]{36}$/)
    expect(a.client_action_id).not.toBe(b.client_action_id)
    expect(a).toEqual({
      client_action_id: a.client_action_id,
      action: 'log_call',
      contact_id: contactId,
      payload: {
        outcome: 'Left Message',
        note: 'call back after 3',
        duration_min: 1,
        next_step: 'follow_up',
        follow_up: { due_date: '2026-10-19', title: 'Follow up: Jessica', type: 'Follow Up' },
        complete_task_id: 'task-1',
      },
    })
  })

  it('drops an empty note, the follow-up when one is already scheduled, and no open task', () => {
    const r = buildActionRequest({
      action: 'log_call', contactId, outcome: 'Interested', note: '   ', durationMin: 5,
      nextStep: 'scheduled', followUp: { dueDate: '2026-10-19', title: 'x' }, completeTaskId: null,
    })
    expect(r.payload).toEqual({ outcome: 'Interested', duration_min: 5, next_step: 'scheduled' })
  })

  it('records why there is no next step, audit-only', () => {
    const r = buildActionRequest({ action: 'log_call', contactId, outcome: 'Not Interested', durationMin: 5, nextStep: 'none', noNextStepReason: 'Not interested' })
    expect(r.payload).toEqual({ outcome: 'Not Interested', duration_min: 5, next_step: 'none', no_next_step_reason: 'Not interested' })
  })

  it('a call on a Bayway New Lead moves it to Attempted, never backwards', () => {
    expect(callStageAdvance('bay', 'New Lead')).toBe('attempted')
    expect(callStageAdvance('bay', 'Attempted')).toBe(null)
    expect(callStageAdvance('bay', 'Contacted/Working')).toBe(null)
    expect(callStageAdvance('bay', null)).toBe(null)
    expect(callStageAdvance('mpg', 'New Lead')).toBe(null)
    const r = buildActionRequest({ action: 'log_call', contactId, outcome: 'No Answer', durationMin: 1, nextStep: 'scheduled', setStage: 'attempted' })
    expect(r.payload.set_stage).toBe('attempted')
    // Parking wins: the call moves the lead to Nurture instead.
    const parked = buildActionRequest({ action: 'log_call', contactId, outcome: 'Interested', durationMin: 5, nextStep: 'none', noNextStepReason: 'Moving to Nurture', setStage: 'attempted' })
    expect(parked.payload.set_stage).toBe('nurture')
  })

  it('parks the lead in Nurture when that is the reason', () => {
    const r = buildActionRequest({ action: 'log_call', contactId, outcome: 'Interested', durationMin: 5, nextStep: 'none', noNextStepReason: 'Moving to Nurture' })
    expect(r.payload).toMatchObject({ next_step: 'none', no_next_step_reason: 'Moving to Nurture', set_stage: 'nurture' })
  })

  it('requires a next step, and a reason when there is none', () => {
    expect(() => buildActionRequest({ action: 'log_call', contactId, outcome: 'Busy', durationMin: 1 })).toThrow(/next step/i)
    expect(() => buildActionRequest({ action: 'log_call', contactId, outcome: 'Busy', durationMin: 1, nextStep: 'none' })).toThrow(/why/i)
    expect(NO_NEXT_STEP_REASONS).toEqual(['Not interested', 'Bad number', 'Moving to Nurture', 'Other'])
  })

  it('requires an outcome for a call and a body for a note', () => {
    expect(() => buildActionRequest({ action: 'log_call', contactId, durationMin: 1 })).toThrow(/outcome/i)
    expect(() => buildActionRequest({ action: 'add_note', contactId, body: ' ' })).toThrow(/note/i)
  })

  it('builds note, task, complete and push requests', () => {
    expect(buildActionRequest({ action: 'add_note', contactId, body: 'Asked for W-2s' }).payload)
      .toEqual({ body: 'Asked for W-2s' })
    expect(buildActionRequest({ action: 'create_task', contactId, dueDate: '2026-10-20', title: 'Follow up: Ana', type: 'Call' }))
      .toMatchObject({ action: 'create_task', contact_id: contactId, payload: { due_date: '2026-10-20', title: 'Follow up: Ana', type: 'Call' } })
    expect(buildActionRequest({ action: 'complete_task', taskId: 't9' }))
      .toMatchObject({ action: 'complete_task', task_id: 't9', payload: {} })
    expect(buildActionRequest({ action: 'push_task', taskId: 't9', dueDate: '2026-10-21' }))
      .toMatchObject({ action: 'push_task', task_id: 't9', payload: { due_date: '2026-10-21' } })
  })

  it('rejects an unknown action', () => {
    expect(() => buildActionRequest({ action: 'delete_everything' })).toThrow()
  })
})

describe('retryRequestFor', () => {
  const original = {
    client_action_id: 'aaa',
    action: 'log_call',
    contact_id: 'c1',
    payload: {
      outcome: 'No Answer', duration_min: 1,
      follow_up: { due_date: '2026-10-19', title: 'Follow up: Jo', type: 'Follow Up' },
      complete_task_id: 't1',
    },
  }
  it('retries only the failed follow-up, with a new id', () => {
    const r = retryRequestFor('create_task', original)
    expect(r).toMatchObject({
      action: 'create_task', contact_id: 'c1',
      payload: { due_date: '2026-10-19', title: 'Follow up: Jo', type: 'Follow Up' },
    })
    expect(r.client_action_id).not.toBe('aaa')
  })
  it('retries only the failed Nurture move', () => {
    const parked = { ...original, payload: { ...original.payload, set_stage: 'credit_repair' } }
    expect(retryRequestFor('set_stage', parked)).toMatchObject({ action: 'set_stage', contact_id: 'c1', payload: { target: 'credit_repair' } })
  })
  it('retries only the failed task completion', () => {
    expect(retryRequestFor('complete_task', original)).toMatchObject({ action: 'complete_task', task_id: 't1' })
  })
  it('retries a single-step request as itself, with a new id', () => {
    const single = { client_action_id: 'bbb', action: 'add_note', contact_id: 'c1', payload: { body: 'x' } }
    const r = retryRequestFor('add_note', single)
    expect(r).toMatchObject({ action: 'add_note', contact_id: 'c1', payload: { body: 'x' } })
    expect(r.client_action_id).not.toBe('bbb')
  })
})

describe('summarizeResult', () => {
  it('says plainly when the lead was deleted in FUB and removed here, with nothing to retry', () => {
    const msg = 'This lead was deleted in FollowUpBoss, so it has been removed from the dashboard.'
    const res = { status: 'error', results: [{ step: 'set_stage', ok: false, contact_removed: true, error: msg }] }
    expect(summarizeResult(res, 'bay')).toEqual({ tone: 'partial', text: msg, failed: [] })
  })
  it('names the CRM on success', () => {
    expect(summarizeResult({ status: 'ok', results: [{ step: 'log_call', ok: true }] }, 'bay'))
      .toEqual({ tone: 'ok', text: 'Call logged in FollowUpBoss', failed: [] })
    expect(summarizeResult({ status: 'ok', results: [{ step: 'complete_task', ok: true }] }, 'mpg').text)
      .toBe('Task completed in Zoho')
  })
  it('lists every step that worked', () => {
    const res = { status: 'ok', results: [
      { step: 'log_call', ok: true }, { step: 'complete_task', ok: true }, { step: 'create_task', ok: true },
    ] }
    expect(summarizeResult(res, 'bay').text).toBe('Call logged, task completed and follow-up scheduled in FollowUpBoss')
  })
  it('says a reschedule when push fell back to complete-and-recreate', () => {
    expect(summarizeResult({ status: 'ok', results: [{ step: 'push_task', ok: true, rescheduled: true }] }, 'bay').text)
      .toBe('Task rescheduled in FollowUpBoss')
  })
  it('names the failed step on a partial', () => {
    const res = { status: 'partial', results: [
      { step: 'log_call', ok: true }, { step: 'create_task', ok: false, error: 'FUB 422' },
    ] }
    expect(summarizeResult(res, 'bay')).toEqual({
      tone: 'partial',
      text: 'Call logged in FollowUpBoss. Follow-up task failed: FUB 422.',
      failed: ['create_task'],
    })
  })
  it('explains an error or a refusal', () => {
    expect(summarizeResult({ status: 'error', results: [{ step: 'log_call', ok: false, error: 'boom' }] }, 'bay'))
      .toEqual({ tone: 'error', text: 'Call failed: boom.', failed: ['log_call'] })
    expect(summarizeResult({ status: 'refused', error: 'Write-back is off for MPG' }, 'mpg'))
      .toEqual({ tone: 'error', text: 'Write-back is off for MPG', failed: [] })
  })
})

describe('summarizeWriteback', () => {
  it('counts outcomes and surfaces the newest failure', () => {
    const rows = [
      { status: 'ok', created_at: '2026-10-18T15:00:00Z', results: [{ step: 'log_call', ok: true }] },
      { status: 'partial', created_at: '2026-10-18T14:00:00Z', results: [{ step: 'log_call', ok: true }, { step: 'create_task', ok: false, error: 'FUB 422' }] },
      { status: 'error', created_at: '2026-10-18T13:00:00Z', results: [{ step: 'log_call', ok: false, error: 'older' }] },
      { status: 'refused', created_at: '2026-10-18T12:00:00Z', results: [{ step: 'log_call', ok: false, error: 'Write-back is off for MPG' }] },
    ]
    expect(summarizeWriteback(rows)).toEqual({
      ok: 1, partial: 1, error: 1, refused: 1, pending: 0,
      latestError: { text: 'FUB 422', at: '2026-10-18T14:00:00Z', step: 'create_task' },
      lastAt: '2026-10-18T15:00:00Z',
    })
  })
  it('is empty for no rows', () => {
    expect(summarizeWriteback([])).toEqual({ ok: 0, partial: 0, error: 0, refused: 0, pending: 0, latestError: null, lastAt: null })
  })
})

describe('needsNextStepPrompt', () => {
  it('prompts after a move when nothing is scheduled, never for Nurture, the call cadence or unknown counts', () => {
    expect(needsNextStepPrompt('working', 0)).toBe(true)
    expect(needsNextStepPrompt('working', 2)).toBe(false)
    expect(needsNextStepPrompt('attempted', 0)).toBe(false)
    expect(needsNextStepPrompt('new_lead', 0)).toBe(false)
    expect(needsNextStepPrompt('credit_repair', 0)).toBe(false)
    expect(needsNextStepPrompt('nurture', 0)).toBe(false)
    expect(needsNextStepPrompt('lost', 0)).toBe(false)
    expect(needsNextStepPrompt('working', undefined)).toBe(false)
    expect(needsNextStepPrompt('working', null)).toBe(false)
  })
})

describe('Lost', () => {
  it('lists the reasons and carries one on a Lost move', () => {
    expect(LOST_REASONS).toEqual(['Not interested', 'Went elsewhere', 'Unreachable', 'Not qualified'])
    expect(buildActionRequest({ action: 'set_stage', contactId: 'c1', target: 'lost', reason: 'Went elsewhere' }).payload)
      .toEqual({ target: 'lost', reason: 'Went elsewhere' })
    expect(buildActionRequest({ action: 'set_stage', contactId: 'c1', target: 'attempted' }).payload).toEqual({ target: 'attempted' })
  })
})

describe('create_contact (new lead)', () => {
  it('builds the request for the chosen book, trimmed, blanks left out', () => {
    expect(buildActionRequest({ action: 'create_contact', businessId: 'bay', firstName: ' Sam ', lastName: 'Lee', phone: '713 555 0100', email: ' ', note: '' }))
      .toMatchObject({ action: 'create_contact', business_id: 'bay', payload: { first_name: 'Sam', last_name: 'Lee', phone: '713 555 0100' } })
    expect(buildActionRequest({ action: 'create_contact', businessId: 'mpg', lastName: 'Ruiz', company: 'Ruiz Deli', note: 'Wants a quote' }).payload)
      .toEqual({ last_name: 'Ruiz', company: 'Ruiz Deli', note: 'Wants a quote' })
  })
  it('says what is missing for each book', () => {
    expect(newLeadProblem({ businessId: 'bay', phone: '713' })).toBe('Add a name')
    expect(newLeadProblem({ businessId: 'bay', firstName: 'Sam' })).toBe('Add a phone or an email')
    expect(newLeadProblem({ businessId: 'mpg', firstName: 'Ana', lastName: 'Ruiz' })).toBe('Zoho needs a company')
    expect(newLeadProblem({ businessId: 'mpg', firstName: 'Ana', company: 'Deli' })).toBe('Zoho needs a last name')
    expect(newLeadProblem({ businessId: 'bay', firstName: 'Sam', email: 's@example.com' })).toBe(null)
    expect(() => buildActionRequest({ action: 'create_contact', businessId: 'bay', firstName: 'Sam' })).toThrow('Add a phone or an email')
  })
  it('reports a created lead', () => {
    expect(summarizeResult({ status: 'ok', results: [{ step: 'create_contact', ok: true }] }, 'bay').text).toBe('Lead created in FollowUpBoss')
  })
})

describe('set_temperature', () => {
  it('builds a request for one contact', () => {
    const r = buildActionRequest({ action: 'set_temperature', contactId: 'c1', temperature: 'warm' })
    expect(r).toMatchObject({ action: 'set_temperature', contact_id: 'c1', payload: { temperature: 'warm' } })
  })
  it('refuses anything but Hot, Warm or Cold', () => {
    expect(() => buildActionRequest({ action: 'set_temperature', contactId: 'c1', temperature: 'lukewarm' })).toThrow('Pick Hot, Warm or Cold')
  })
  it('isConversation is true for Interested and Not Interested only', () => {
    expect(['Interested', 'Not Interested', 'Left Message', 'No Answer'].map(isConversation)).toEqual([true, true, false, false])
  })
})

describe('promote_prospect', () => {
  const base = { action: 'promote_prospect', prospectId: 'p1', touchId: 't1' }
  it('builds the request with only what was given', () => {
    const r = buildActionRequest({ ...base, note: ' Wants a quote ', followUp: { dueDate: '2026-11-10', title: 'Call back' } })
    expect(r).toMatchObject({
      action: 'promote_prospect', business_id: 'mpg', prospect_id: 'p1', touch_id: 't1',
      payload: { note: 'Wants a quote', follow_up: { due_date: '2026-11-10', title: 'Call back' } },
    })
    expect(buildActionRequest(base).payload).toEqual({})
  })
  it('carries link and create-new choices', () => {
    expect(buildActionRequest({ ...base, linkLeadId: 'z9' }).payload).toEqual({ link_lead_id: 'z9' })
    expect(buildActionRequest({ ...base, createNew: true }).payload).toEqual({ create_new: true })
  })
  it('throws when an id is missing', () => {
    expect(() => buildActionRequest({ ...base, prospectId: '' })).toThrow('Missing prospect')
    expect(() => buildActionRequest({ ...base, touchId: undefined })).toThrow('Missing visit')
  })
  it('gives a fresh client_action_id each call', () => {
    expect(buildActionRequest(base).client_action_id).not.toBe(buildActionRequest(base).client_action_id)
  })
})

describe('set_fields', () => {
  it('builds the request', () => {
    const r = buildActionRequest({ action: 'set_fields', contactId: 'c1', fields: { Software: 'Toast' } })
    expect(r).toMatchObject({ action: 'set_fields', contact_id: 'c1', payload: { fields: { Software: 'Toast' } } })
  })
  it('refuses an empty save', () => {
    expect(() => buildActionRequest({ action: 'set_fields', contactId: 'c1', fields: {} })).toThrow('Nothing to save')
  })
  it('refuses a number that is not finite (NaN would clear the field)', () => {
    expect(() => buildActionRequest({ action: 'set_fields', contactId: 'c1', fields: { Monthly_Volume_1: NaN } })).toThrow(/Monthly_Volume_1/)
    expect(() => buildActionRequest({ action: 'set_fields', contactId: 'c1', fields: { Monthly_Volume_1: Infinity } })).toThrow(/Monthly_Volume_1/)
    expect(buildActionRequest({ action: 'set_fields', contactId: 'c1', fields: { Monthly_Volume_1: 0 } }).payload.fields).toEqual({ Monthly_Volume_1: 0 })
  })
  it('summarizes a saved fact', () => {
    expect(summarizeResult({ status: 'ok', results: [{ step: 'set_fields', ok: true }] }, 'mpg').text).toBe('Facts saved in Zoho')
  })
})
