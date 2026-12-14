import { describe, it, expect } from 'vitest'
import { nextStepFor, botState, docsReminderText, moveTargets } from './recordState'

// 2026-12-10 is a Thursday.
const NOW = new Date('2026-12-10T09:00:00').getTime()
const at = (d, t = '15:00:00') => new Date(`${d}T${t}`).toISOString()

describe('nextStepFor', () => {
  it('takes the earliest open task and says how late it is', () => {
    const tasks = [{ id: 'b', title: 'Send LE', due_at: at('2026-12-12') }, { id: 'a', title: 'Call about rate lock', due_at: at('2026-12-08') }]
    expect(nextStepFor({ tasks, stage: 'Disclosed', biz: 'bay', now: NOW })).toEqual({
      kind: 'task', taskId: 'a', title: 'Call about rate lock', dueAt: at('2026-12-08'), overdue: 2, label: '2 days overdue',
    })
  })
  it('due today and due later', () => {
    expect(nextStepFor({ tasks: [{ id: 'a', title: 'x', due_at: at('2026-12-10') }], stage: 'Open', biz: 'mpg', now: NOW }).label).toBe('Due today')
    expect(nextStepFor({ tasks: [{ id: 'a', title: 'x', due_at: at('2026-12-15') }], stage: 'Open', biz: 'mpg', now: NOW }).label).toBe('Due Tue, Dec 15')
  })
  it('falls back to the call cadence, then to none', () => {
    expect(nextStepFor({ tasks: [], stage: 'Attempted', biz: 'bay', now: NOW })).toMatchObject({ kind: 'cadence', title: 'Next call attempt' })
    expect(nextStepFor({ tasks: [], stage: 'Pre-Approved', biz: 'bay', now: NOW })).toEqual({ kind: 'none' })
  })
})

describe('botState', () => {
  const drafts = [{ created_at: '2026-12-08T10:00:00Z' }, { created_at: '2026-12-09T10:00:00Z' }]
  it('is null with no recent drafts', () => {
    expect(botState({ drafts: [], lastTouchAt: null, name: 'Marcus Ramirez' })).toBeNull()
  })
  it('paused when he touched the lead after the newest draft', () => {
    expect(botState({ drafts, lastTouchAt: '2026-12-09T18:00:00Z', name: 'Marcus Ramirez' })).toEqual({ state: 'paused', text: "Bot paused: you're talking to Marcus" })
  })
  it('following up otherwise', () => {
    expect(botState({ drafts, lastTouchAt: '2026-12-08T18:00:00Z', name: 'Marcus Ramirez' })).toEqual({ state: 'active', text: 'Bot is following up' })
  })
})

describe('docsReminderText', () => {
  it('lists every outstanding doc in one plain text', () => {
    expect(docsReminderText('Marcus Ramirez', ['W-2s', 'Bank statements', 'Gift letter'])).toBe(
      'Hi Marcus, quick reminder on what I still need for your file: W-2s, Bank statements and Gift letter. You can text photos back here or email them to me. Thanks.',
    )
    expect(docsReminderText('Marcus', ['W-2s'])).toContain('your file: W-2s.')
  })
})

describe('moveTargets', () => {
  it('lists the book\'s stages without Lost', () => {
    expect(moveTargets('bay').map((t) => t.key)).not.toContain('lost')
    expect(moveTargets('bay')[0]).toEqual({ key: 'new_lead', label: 'New Lead' })
    expect(moveTargets('mpg').map((t) => t.label)).toContain('Initial Lead Follow Up')
  })
})
