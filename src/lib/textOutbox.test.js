// The text outbox rules: who can be texted, when, how many wait, and that a
// milestone lines up one text, once.
import { describe, it, expect } from 'vitest'
import { DEFAULT_MILESTONES, MAX_WAITING, buildStatusTexts, composeStatusText, expiredLine, fillMe, recentSince, resolveTexting, stopCheck, textPhone, textingWindow } from './textOutbox'
import { milestoneOf } from './statusUpdates'

const HOURS = resolveTexting(null)
const at = (iso) => Date.parse(iso)

describe('resolveTexting', () => {
  it('starts at 8 AM to 9 PM and can only be narrowed', () => {
    expect(HOURS).toEqual({ start: 8, end: 21, milestones: DEFAULT_MILESTONES })
    expect(resolveTexting({ start: 6, end: 23 })).toMatchObject({ start: 8, end: 21 })
    expect(resolveTexting({ start: 10, end: 18 })).toMatchObject({ start: 10, end: 18 })
    expect(resolveTexting({ start: 18, end: 10 })).toMatchObject({ start: 8, end: 21 })
  })
  it('keeps an empty milestone list (all off) and drops unknown ones', () => {
    expect(resolveTexting({ milestones: [] }).milestones).toEqual([])
    expect(resolveTexting({ milestones: ['funded', 'nope'] }).milestones).toEqual(['funded'])
  })
})

describe('textPhone', () => {
  it('takes whole US numbers only', () => {
    expect(textPhone('(713) 555-0142')).toBe('+17135550142')
    expect(textPhone('1-713-555-0142')).toBe('+17135550142')
    for (const bad of [null, '', '555-0142', '+44 20 7946 0958', '713555014211']) expect(textPhone(bad)).toBeNull()
  })
})

describe('textingWindow', () => {
  it('opens at 8 AM and closes at 9 PM where the number is', () => {
    const houston = '+17135550142' // Central, UTC-6 in December
    expect(textingWindow(houston, HOURS, at('2026-12-21T13:59:00Z')).ok).toBe(false)
    expect(textingWindow(houston, HOURS, at('2026-12-21T14:00:00Z')).ok).toBe(true)
    expect(textingWindow(houston, HOURS, at('2026-12-22T02:59:00Z')).ok).toBe(true)
    expect(textingWindow(houston, HOURS, at('2026-12-22T03:00:00Z'))).toEqual({ ok: false, reason: 'Texts go out 8 AM to 9 PM, their time.' })
  })
  it("uses the number's own zone, not the LO's", () => {
    // 8:30 AM Central is 6:30 AM in Los Angeles.
    expect(textingWindow('+12135550142', HOURS, at('2026-12-21T14:30:00Z')).ok).toBe(false)
  })
  it('follows narrower hours', () => {
    expect(textingWindow('+17135550142', { start: 10, end: 18 }, at('2026-12-21T15:00:00Z')).ok).toBe(false)
  })
})

describe('stopCheck', () => {
  const stopped = stopCheck([{ phone_digits: '7135550142', contact_id: 'c1' }, { phone_digits: '7135550199', contact_id: null }])
  it('matches the number however it is written, or the person', () => {
    expect(stopped('+1 (713) 555-0142')).toBe(true)
    expect(stopped('7135550100', 'c1')).toBe(true)
    expect(stopped('7135550100', 'c2')).toBe(false)
    expect(stopped(null, null)).toBe(false)
  })
})

describe('buildStatusTexts', () => {
  const loan = (n, o = {}) => ({ id: `l${n}`, business_id: 'bay', contact_id: `c${n}`, borrower_first: 'Sam', ...o })
  const contact = (n, o = {}) => ({ id: `c${n}`, name: 'Sam Sample', phone: `71355501${String(n).padStart(2, '0')}`, ...o })
  const ms = (n, key = 'clear_to_close') => ({ loan_id: `l${n}`, milestone_key: key, reached_at: '2026-12-21' })
  const build = (o = {}) => buildStatusTexts({ milestones: [ms(1)], loans: [loan(1)], contacts: [contact(1)], existing: [], stopped: () => false, ...o })

  it('writes one borrower text with a one-time key', () => {
    expect(build().rows).toEqual([{
      business_id: 'bay', contact_id: 'c1', to_phone_e164: '+17135550101',
      body: composeStatusText(milestoneOf('clear_to_close'), 'Sam'),
      source: 'status_update', source_ref: 'l1', ref_key: 'status_update:l1:clear_to_close', label: 'Clear to close',
    }])
  })
  it('never lines up the same milestone twice, whatever became of the first', () => {
    for (const status of ['waiting', 'sent', 'skipped', 'expired']) {
      const r = build({ existing: [{ id: 't', ref_key: 'status_update:l1:clear_to_close', source_ref: 'l1', status }] })
      expect(r).toMatchObject({ rows: [], replaced: [], skipped: { already: 1 } })
    }
  })
  it('replaces a waiting text that a newer milestone outdates', () => {
    const old = { id: 'old', ref_key: 'status_update:l1:disclosed', source_ref: 'l1' }
    expect(build({ existing: [{ ...old, status: 'waiting' }] })).toMatchObject({ replaced: ['old'], rows: [{ label: 'Clear to close' }] })
    expect(build({ existing: [{ ...old, status: 'sent' }] }).replaced).toEqual([])
  })
  it('leaves out STOP and do-not-call numbers', () => {
    expect(build({ stopped: () => true })).toMatchObject({ rows: [], skipped: { stopped: 1 } })
    expect(build({ dnc: new Set(['+17135550101']) })).toMatchObject({ rows: [], skipped: { stopped: 1 } })
  })
  it('leaves out loans with no phone, scenarios, MPG and milestones that are off', () => {
    expect(build({ contacts: [contact(1, { phone: null })] })).toMatchObject({ rows: [], skipped: { no_phone: 1 } })
    expect(build({ loans: [loan(1, { scenario_auto: true })] }).rows).toEqual([])
    expect(build({ loans: [loan(1, { business_id: 'mpg' })] }).rows).toEqual([])
    expect(build({ milestones: [ms(1, 'title_ordered')] })).toMatchObject({ rows: [], skipped: { off: 1 } })
  })
  it('stops at 50 waiting', () => {
    const many = [1, 2, 3]
    const r = build({ milestones: many.map((n) => ms(n)), loans: many.map((n) => loan(n)), contacts: many.map((n) => contact(n)), waiting: MAX_WAITING - 2 })
    expect(r.rows).toHaveLength(2)
    expect(r.skipped.full).toBe(1)
  })
})

describe('wording', () => {
  it('fills in who it is from, and always reads as a sentence', () => {
    const body = composeStatusText(milestoneOf('clear_to_close'), 'Sam Sample')
    expect(fillMe(body, 'Pat')).toBe("Hi Sam, it's Pat with Bayway. Quick update on your loan: you're clear to close. Text me back with any questions.")
    expect(fillMe(body, null)).toContain("it's your loan officer with Bayway")
  })
  it('counts expired texts', () => {
    expect(expiredLine(0)).toBeNull()
    expect(expiredLine(1)).toBe('1 text expired without being sent.')
    expect(expiredLine(2)).toBe('2 texts expired without being sent.')
  })
  it('looks back 3 days', () => expect(recentSince(at('2026-12-21T12:00:00Z'))).toBe('2026-12-18T12:00:00.000Z'))
})
