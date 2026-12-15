import { describe, it, expect } from 'vitest'
import { planSteps, shouldStop, overallStatus } from './plan.ts'

describe('planSteps', () => {
  it('plans one set_fields step', () => {
    expect(planSteps({ action: 'set_fields', payload: { fields: { Software: 'Toast' } } })).toEqual([{ step: 'set_fields', fields: { Software: 'Toast' } }])
  })
  it('orders a full Log call as call, complete, follow-up', () => {
    const steps = planSteps({
      action: 'log_call',
      contact_id: 'c1',
      payload: {
        outcome: 'Left Message', note: 'vm', duration_min: 1,
        complete_task_id: 't1',
        follow_up: { due_date: '2026-10-19', title: 'Follow up: Jo', type: 'Follow Up' },
      },
    })
    expect(steps.map((s) => s.step)).toEqual(['log_call', 'complete_task', 'create_task'])
    expect(steps[0]).toEqual({ step: 'log_call', outcome: 'Left Message', note: 'vm', durationMin: 1 })
    expect(steps[1]).toEqual({ step: 'complete_task', taskId: 't1' })
    expect(steps[2]).toEqual({ step: 'create_task', title: 'Follow up: Jo', type: 'Follow Up', dueDate: '2026-10-19' })
  })

  it('parks the lead in Nurture last, after the call, completion and follow-up', () => {
    const steps = planSteps({
      action: 'log_call',
      payload: {
        outcome: 'Interested', complete_task_id: 't1',
        follow_up: { due_date: '2026-10-21', title: 'Follow up', type: 'Follow Up' },
        set_stage: 'credit_repair',
      },
    })
    expect(steps.map((s) => s.step)).toEqual(['log_call', 'complete_task', 'create_task', 'set_stage'])
    expect(steps.at(-1)).toEqual({ step: 'set_stage', target: 'credit_repair' })
  })

  it('writes the Lost reason as a note after the move', () => {
    expect(planSteps({ action: 'set_stage', payload: { target: 'lost', reason: 'Went elsewhere' } })).toEqual([
      { step: 'set_stage', target: 'lost' },
      { step: 'add_note', subject: null, body: 'Marked Lost: Went elsewhere' },
    ])
    expect(planSteps({ action: 'set_stage', payload: { target: 'lost' } })).toEqual([{ step: 'set_stage', target: 'lost' }])
  })

  it('plans a bare call as one step', () => {
    expect(planSteps({ action: 'log_call', payload: { outcome: 'Busy' } }).map((s) => s.step)).toEqual(['log_call'])
  })

  it('plans each single action as one step', () => {
    expect(planSteps({ action: 'add_note', payload: { body: 'x' } })).toEqual([{ step: 'add_note', subject: null, body: 'x' }])
    expect(planSteps({ action: 'create_task', payload: { due_date: '2026-10-20', title: 'T' } }))
      .toEqual([{ step: 'create_task', title: 'T', type: 'Follow Up', dueDate: '2026-10-20' }])
    expect(planSteps({ action: 'complete_task', task_id: 't9', payload: {} })).toEqual([{ step: 'complete_task', taskId: 't9' }])
    expect(planSteps({ action: 'push_task', task_id: 't9', payload: { due_date: '2026-10-21' } }))
      .toEqual([{ step: 'push_task', taskId: 't9', dueDate: '2026-10-21' }])
    expect(planSteps({ action: 'whoami' })).toEqual([{ step: 'whoami' }])
  })

  it('sets a temperature as one step', () => {
    expect(planSteps({ action: 'set_temperature', payload: { temperature: 'hot' } })).toEqual([
      { step: 'set_temperature', temperature: 'hot' },
    ])
  })

  it('throws on an unknown action', () => {
    expect(() => planSteps({ action: 'merge_contacts' })).toThrow(/Unknown action/)
  })
})

describe('shouldStop', () => {
  it('stops only after a failed call', () => {
    expect(shouldStop('log_call', false)).toBe(true)
    expect(shouldStop('log_call', true)).toBe(false)
    expect(shouldStop('complete_task', false)).toBe(false)
    expect(shouldStop('create_task', false)).toBe(false)
  })
})

describe('overallStatus', () => {
  it('is ok, partial or error', () => {
    expect(overallStatus([{ ok: true }, { ok: true }])).toBe('ok')
    expect(overallStatus([{ ok: true }, { ok: false }])).toBe('partial')
    expect(overallStatus([{ ok: false }])).toBe('error')
  })
})

describe('planSteps: create_contact', () => {
  const person = { first_name: 'Sam', last_name: 'Lee', phone: '713', email: '', company: '' }
  it('creates, then adds the note when there is one', () => {
    expect(planSteps({ action: 'create_contact', business_id: 'bay', payload: { ...person, note: 'Met at open house' } })).toEqual([
      { step: 'create_contact', person: { firstName: 'Sam', lastName: 'Lee', phone: '713', email: '', company: '' } },
      { step: 'add_note', subject: null, body: 'Met at open house' },
    ])
    expect(planSteps({ action: 'create_contact', business_id: 'bay', payload: person }).map((s) => s.step)).toEqual(['create_contact'])
  })
  it('stops after a failed create', () => {
    expect(shouldStop('create_contact', false)).toBe(true)
    expect(shouldStop('create_contact', true)).toBe(false)
  })
})

describe('planSteps: promote_prospect', () => {
  const req = (payload) => ({ action: 'promote_prospect', business_id: 'mpg', prospect_id: 'p1', touch_id: 't1', payload })
  it('promotes, then adds the note, then the follow-up', () => {
    expect(planSteps(req({ note: 'Walk-in · Warm', follow_up: { due_date: '2026-11-10', title: 'Bring statement' } }))).toEqual([
      { step: 'promote' },
      { step: 'add_note', subject: 'Walk-in', body: 'Walk-in · Warm' },
      { step: 'create_task', title: 'Bring statement', type: 'Follow Up', dueDate: '2026-11-10' },
    ])
  })
  it('titles a follow-up without a title "Follow up"', () => {
    expect(planSteps(req({ follow_up: { due_date: '2026-11-10' } }))).toEqual([
      { step: 'promote' },
      { step: 'create_task', title: 'Follow up', type: 'Follow Up', dueDate: '2026-11-10' },
    ])
  })
  it('is one step without a note or a follow-up', () => {
    expect(planSteps(req({}))).toEqual([{ step: 'promote' }])
    expect(planSteps({ action: 'promote_prospect' })).toEqual([{ step: 'promote' }])
  })
  it('stops after a failed promote', () => {
    expect(shouldStop('promote', false)).toBe(true)
    expect(shouldStop('promote', true)).toBe(false)
  })
})
