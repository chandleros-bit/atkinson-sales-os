import { describe, it, expect } from 'vitest'
import { CALL_OUTCOMES, TALKED_FOLLOW_UPS, followUpFor, outcomeRequest } from './outcomes'
import { OUTCOMES } from './crmActions'

// Thu 2026-12-10, local.
const NOW = new Date('2026-12-10T09:00:00')

describe('followUpFor', () => {
  it('Voicemail +2 days, No answer next business day, Bad number none', () => {
    expect(followUpFor('voicemail', { now: NOW })).toBe('2026-12-12')
    expect(followUpFor('no_answer', { now: NOW })).toBe('2026-12-11')
    expect(followUpFor('no_answer', { now: new Date('2026-12-11T09:00:00') })).toBe('2026-12-14')
    expect(followUpFor('bad_number', { now: NOW })).toBeNull()
  })
  it('Talked uses his pick', () => {
    expect(followUpFor('talked', { choice: 'tomorrow', now: NOW })).toBe('2026-12-11')
    expect(followUpFor('talked', { choice: 'in3', now: NOW })).toBe('2026-12-13')
    expect(followUpFor('talked', { choice: 'week', now: NOW })).toBe('2026-12-17')
    expect(followUpFor('talked', { choice: 'pick', picked: '2026-12-22', now: NOW })).toBe('2026-12-22')
  })
  it('Talked defaults to tomorrow, and a pick with no date throws', () => {
    expect(followUpFor('talked', { now: NOW })).toBe('2026-12-11')
    expect(() => followUpFor('talked', { choice: 'pick', now: NOW })).toThrow(/date/)
  })
})

describe('outcomeRequest', () => {
  const base = { contactId: 'c1', name: 'Marcus Ramirez', biz: 'bay', stage: 'Disclosed', now: NOW }
  it('Talked logs Interested with his follow-up and note', () => {
    const r = outcomeRequest({ ...base, outcome: 'talked', choice: 'in3', note: 'Wants to lock Monday', completeTaskId: 't1' })
    expect(r.action).toBe('log_call')
    expect(r.contact_id).toBe('c1')
    expect(r.payload).toMatchObject({
      outcome: 'Interested', note: 'Wants to lock Monday', next_step: 'follow_up',
      follow_up: { due_date: '2026-12-13', title: 'Follow up: Marcus' }, complete_task_id: 't1',
    })
  })
  it('Bad number has no next step', () => {
    expect(outcomeRequest({ ...base, outcome: 'bad_number' }).payload).toMatchObject({
      outcome: 'Bad Number', next_step: 'none', no_next_step_reason: 'Bad number',
    })
  })
  it('a New Lead call moves it to Attempted', () => {
    expect(outcomeRequest({ ...base, stage: 'New Lead', outcome: 'no_answer' }).payload.set_stage).toBe('attempted')
  })

  it('every outcome maps to a real FUB/Zoho call outcome', () => {
    for (const o of CALL_OUTCOMES) expect(OUTCOMES).toContain(o.crm)
    for (const o of CALL_OUTCOMES) {
      expect(() => outcomeRequest({ ...base, outcome: o.key })).not.toThrow()
    }
  })
  it('MPG logs the same outcomes; a Not Contacted lead moves to Initial Lead Follow Up', () => {
    const r = outcomeRequest({ ...base, biz: 'mpg', stage: 'Not Contacted', outcome: 'voicemail' })
    expect(r.payload).toMatchObject({ outcome: 'Left Message', next_step: 'follow_up' })
    expect(r.payload.set_stage).toBe('follow_up')
    const later = outcomeRequest({ ...base, biz: 'mpg', stage: 'Qualified', outcome: 'voicemail' })
    expect(later.payload.set_stage).toBeUndefined()
  })
  it('a Bad number on a New Lead still moves to Attempted', () => {
    expect(outcomeRequest({ ...base, stage: 'New Lead', outcome: 'bad_number' }).payload.set_stage).toBe('attempted')
  })
  it('Voicemail and No answer carry a dated follow-up', () => {
    expect(outcomeRequest({ ...base, outcome: 'voicemail' }).payload.follow_up.due_date).toBe('2026-12-12')
    expect(outcomeRequest({ ...base, outcome: 'no_answer' }).payload.follow_up.due_date).toBe('2026-12-11')
  })
  it('omits the note and completed task when not given', () => {
    const p = outcomeRequest({ ...base, outcome: 'voicemail', note: '   ' }).payload
    expect(p.note).toBeUndefined()
    expect(p.complete_task_id).toBeUndefined()
  })
  it('throws on a missing contact id or an unknown outcome', () => {
    expect(() => outcomeRequest({ ...base, contactId: null, outcome: 'talked' })).toThrow(/contact/i)
    expect(() => outcomeRequest({ ...base, outcome: 'nope' })).toThrow(/how the call went/)
  })
  it('the assistant cannot log calls: Done only completes the task', () => {
    const r = outcomeRequest({ ...base, role: 'assistant', outcome: 'talked', completeTaskId: 't9' })
    expect(r.action).toBe('complete_task')
    expect(r.task_id).toBe('t9')
    expect(() => outcomeRequest({ ...base, role: 'assistant', outcome: 'talked' })).toThrow(/task/i)
  })
})

it('has the four outcomes and four Talked choices', () => {
  expect(CALL_OUTCOMES.map((o) => o.label)).toEqual(['Talked', 'Voicemail', 'No answer', 'Bad number'])
  expect(TALKED_FOLLOW_UPS.map((o) => o.label)).toEqual(['Tomorrow', '3 days', '1 week', 'Pick a date'])
})
