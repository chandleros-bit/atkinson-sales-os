import { describe, it, expect } from 'vitest'
import { nextStepFor, botState, docsReminderText, moveTargets, recordHealth, peopleFor } from './recordState'
import { resolveRules } from './priorityQueue'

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
    expect(nextStepFor({ tasks: [], stage: 'Pre-Approved', biz: 'bay', now: NOW })).toEqual({ kind: 'none', label: 'No next step' })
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

describe('nextStepFor review fixes', () => {
  const only = (due_at) => nextStepFor({ tasks: [{ id: 'a', title: 'x', due_at }], stage: 'Open', biz: 'mpg', now: NOW })
  it('reads date-only dues as their calendar date, like the board', () => {
    expect(only('2026-12-15T00:00:00+00:00').label).toBe('Due Tue, Dec 15')
    expect(only('2026-12-10T00:00:00+00:00').label).toBe('Due today')
    expect(only('2026-12-08T00:00:00+00:00')).toMatchObject({ overdue: 2, label: '2 days overdue' })
    expect(only('2026-12-09T00:00:00+00:00').label).toBe('1 day overdue')
  })
  it('sorts by instant, unparseable or missing due last, ties by id', () => {
    const none = { id: 'z', title: 'none', due_at: null }
    const bad = { id: 'y', title: 'bad', due_at: 'nonsense' }
    const b = { id: 'b', title: 'tie b', due_at: at('2026-12-12') }
    const a = { id: 'a', title: 'tie a', due_at: at('2026-12-12') }
    const c = { id: 'c', title: 'earlier instant', due_at: '2026-12-12T01:00:00+14:00' }
    const pick = (tasks) => nextStepFor({ tasks, stage: 'Open', biz: 'mpg', now: NOW }).taskId
    expect(pick([none, bad, b, a, c])).toBe('c')
    expect(pick([none, bad, b, a])).toBe('a')
    expect(pick([none, bad])).toBe('y')
  })
  it('a task with no due date keeps its label', () => {
    expect(only(null)).toMatchObject({ kind: 'task', label: 'No due date', overdue: 0 })
  })
  it('none carries a label', () => {
    expect(nextStepFor({ tasks: [], stage: 'Pre-Approved', biz: 'bay', now: NOW })).toEqual({ kind: 'none', label: 'No next step' })
  })
  it('parked stages still show an open task on the record page', () => {
    expect(nextStepFor({ tasks: [{ id: 'a', title: 'Check in', due_at: at('2026-12-12') }], stage: 'Nurture / Credit Repair', biz: 'bay', now: NOW }))
      .toMatchObject({ kind: 'task', title: 'Check in' })
  })
  it('MPG cadence stages fall back to the cadence', () => {
    for (const stage of ['Not Contacted', 'Initial Lead Follow Up']) {
      expect(nextStepFor({ tasks: [], stage, biz: 'mpg', now: NOW }).kind).toBe('cadence')
    }
  })
  it('now defaults to the current time', () => {
    expect(nextStepFor({ tasks: [{ id: 'a', title: 'x', due_at: at('2020-01-01') }], stage: 'Open', biz: 'mpg' }).overdue).toBeGreaterThan(100)
  })
})

describe('botState review fixes', () => {
  const now = new Date('2026-12-10T12:00:00Z').getTime()
  const fresh = [{ created_at: '2026-12-09T10:00:00Z' }]
  it('ignores drafts older than 14 days', () => {
    expect(botState({ drafts: [{ created_at: '2026-11-20T10:00:00Z' }], lastTouchAt: null, name: 'Marcus', now })).toBeNull()
    expect(botState({ drafts: [{ created_at: '2026-11-27T10:00:00Z' }], lastTouchAt: null, name: 'Marcus', now })).toMatchObject({ state: 'active' })
  })
  it('ignores unparseable draft dates', () => {
    expect(botState({ drafts: [{ created_at: 'junk' }], lastTouchAt: null, name: 'Marcus', now })).toBeNull()
    expect(botState({ drafts: [{ created_at: 'zzz' }, ...fresh], lastTouchAt: null, name: 'Marcus', now }).state).toBe('active')
  })
  it('a touch equal to the newest draft stays active', () => {
    expect(botState({ drafts: fresh, lastTouchAt: '2026-12-09T10:00:00Z', name: 'Marcus', now }).state).toBe('active')
  })
  it('is neutral when the touch read failed', () => {
    expect(botState({ drafts: fresh, lastTouchAt: null, name: 'Marcus Ramirez', now, touchKnown: false })).toEqual({ state: 'unknown', text: 'Bot has drafts for Marcus' })
  })
})

describe('docsReminderText review fixes', () => {
  it('empty docs give an empty text', () => {
    expect(docsReminderText('Marcus', [])).toBe('')
    expect(docsReminderText('Marcus', null)).toBe('')
  })
  it('a blank name says Hi there', () => {
    expect(docsReminderText('  ', ['W-2s'])).toMatch(/^Hi there, /)
    expect(docsReminderText(null, ['W-2s'])).toMatch(/^Hi there, /)
  })
})

describe('moveTargets review fixes', () => {
  it('Bayway leaves out Lost and the Arive closing stages', () => {
    const labels = moveTargets('bay').map((t) => t.label)
    expect(moveTargets('bay').map((t) => t.key)).not.toContain('lost')
    for (const l of ['Processing', 'Clear to Close', 'Funded this month']) expect(labels).not.toContain(l)
  })
  it('MPG keys are exact', () => {
    expect(moveTargets('mpg').map((t) => t.key)).toEqual(['not_contacted', 'follow_up', 'open', 'submitted', 'approved', 'closed_non_compatible', 'nurture'])
  })
})

describe('recordHealth', () => {
  const DAY = 86400000
  const ago = (n) => new Date(NOW - n * DAY).toISOString()
  const rules = resolveRules(null)
  const board = { id: 'c1', business_id: 'bay', stage: 'Contacted/Working', stage_since: ago(9), open_task_count: 1, oldest_open_due_at: ago(-3) }
  const signal = (over) => ({ last_outbound_at: ago(1), last_inbound_at: null, crm_last_activity_at: null, crm_created_at: ago(30), ...over })

  it('measures quiet from the real touches', () => {
    expect(recordHealth({ board, signal: signal(), rules, touchKnown: true, now: NOW }).quiet).toBe(null)
    expect(recordHealth({ board, signal: signal({ last_outbound_at: ago(9) }), rules, touchKnown: true, now: NOW }).quiet.text).toBe('Quiet 9d / limit 5')
  })
  it("doesn't call a lead quiet when its touches couldn't be read", () => {
    expect(recordHealth({ board, signal: signal({ last_outbound_at: null }), rules, touchKnown: false, now: NOW }).quiet).toBe(null)
  })
  it('has nothing without a board row', () => {
    expect(recordHealth({ board: null, signal: signal(), rules, touchKnown: true, now: NOW })).toEqual({ quiet: null, stuck: null })
  })
})

describe('peopleFor', () => {
  it('Bayway: agents, title company, co-borrower', () => {
    const out = peopleFor({ biz: 'bay', loan: { title_company: 'Acme Title', co_borrower_name: 'Pat' }, agents: [{ id: 1, kind: 'buyer_agent', name: 'Al', matched_name: 'Alan', matched_contact_id: 'a1' }] })
    expect(out.map((p) => [p.role, p.name, p.contactId || null])).toEqual([["Buyer's agent", 'Alan', 'a1'], ['Title company', 'Acme Title', null], ['Co-borrower', 'Pat', null]])
  })
  // A Zoho Lead IS the merchant contact (First_Name/Last_Name, role in
  // Designation). raw.Owner is the Zoho record owner (Chandler), not the
  // merchant's owner, so it is never listed.
  it('MPG: the business, then the lead contact under their Designation; never the Zoho record owner', () => {
    const raw = { Company: 'Lee Cafe', First_Name: 'Lee', Last_Name: 'Park', Designation: 'Owner', Owner: { name: 'Chandler Atkinson' } }
    const out = peopleFor({ biz: 'mpg', raw, name: 'Lee Park' })
    expect(out).toEqual([{ key: 'co', role: 'Business', name: 'Lee Cafe' }, { key: 'contact', role: 'Owner', name: 'Lee Park' }])
    expect(JSON.stringify(out)).not.toContain('Chandler')
    // No name passed: Zoho's own name fields.
    expect(peopleFor({ biz: 'mpg', raw: { ...raw, Designation: ' Manager ' } })[1]).toEqual({ key: 'contact', role: 'Manager', name: 'Lee Park' })
    expect(peopleFor({ biz: 'mpg', raw: { ...raw, Full_Name: 'Lee J Park' } })[1].name).toBe('Lee J Park')
  })
  it('MPG: no Designation (or a blank one) lists the business only', () => {
    expect(peopleFor({ biz: 'mpg', raw: { Company: 'Joe Cafe', First_Name: 'Joe' }, name: 'Joe' })).toEqual([{ key: 'co', role: 'Business', name: 'Joe Cafe' }])
    expect(peopleFor({ biz: 'mpg', raw: { Company: 'Joe Cafe', Designation: '  ' }, name: 'Joe' })).toHaveLength(1)
    expect(peopleFor({ biz: 'mpg', raw: { Designation: 'Owner' } })).toEqual([])
    expect(peopleFor({ biz: 'mpg', raw: { Owner: { name: 'Chandler' } } })).toEqual([])
  })
})
