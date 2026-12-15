import { describe, it, expect } from 'vitest'
import { mapActivity, occurredAt, snippet, callDirection, dedupeByExternalId, emailDirection, myEmailsFrom, emailPassPlan, isEmailEvent } from './fub-activity.ts'

describe('occurredAt', () => {
  it('prefers appointment date over created', () => {
    expect(
      occurredAt({ date: '2026-07-12T15:00:00Z', created: '2026-07-01T00:00:00Z' }, 'appointment'),
    ).toBe('2026-07-12T15:00:00Z')
  })
  it('falls back to created for a call', () => {
    expect(occurredAt({ created: '2026-07-10T00:00:00Z' }, 'call')).toBe('2026-07-10T00:00:00Z')
  })
  it('returns null when nothing matches', () => {
    expect(occurredAt({}, 'note')).toBe(null)
  })
  it('prefers created then falls back to sent for text and email', () => {
    expect(occurredAt({ created: 'c', sent: 's' }, 'text')).toBe('c')
    expect(occurredAt({ sent: 's' }, 'email')).toBe('s')
  })
})

describe('snippet', () => {
  it('uses call note, then outcome, then a duration fallback', () => {
    expect(snippet({ note: 'Left VM' }, 'call')).toBe('Left VM')
    expect(snippet({ outcome: 'No answer' }, 'call')).toBe('No answer')
    expect(snippet({ duration: 42 }, 'call')).toBe('Call · 42s')
    expect(snippet({}, 'call')).toBe('Call')
  })
  it('uses text body and email subject', () => {
    expect(snippet({ message: 'Got the docs' }, 'text')).toBe('Got the docs')
    expect(snippet({ subject: 'Pre-approval' }, 'email')).toBe('Pre-approval')
  })
})

describe('callDirection', () => {
  it('reads FUB isIncoming: false is outbound, true is inbound', () => {
    expect(callDirection({ isIncoming: false })).toBe('outbound')
    expect(callDirection({ isIncoming: true })).toBe('inbound')
  })
  it('returns null when isIncoming is missing or not a boolean', () => {
    expect(callDirection({})).toBe(null)
    expect(callDirection({ isIncoming: 'no' })).toBe(null)
  })
})

describe('mapActivity', () => {
  const contactIdByExternal = new Map([['501', 'uuid-contact']])
  it('namespaces external_id by type and resolves contact_id from personId', () => {
    const row = mapActivity(
      { id: 12, personId: 501, created: '2026-07-12T14:00:00Z', note: 'Discussed FHA', isIncoming: false },
      'call',
      contactIdByExternal,
    )
    expect(row).toMatchObject({
      business_id: 'bay',
      source_crm: 'fub',
      external_id: 'call-12',
      type: 'call',
      contact_id: 'uuid-contact',
      occurred_at: '2026-07-12T14:00:00Z',
      notes: 'Discussed FHA',
      direction: 'outbound',
    })
    expect(row.raw).toEqual({ id: 12, personId: 501, created: '2026-07-12T14:00:00Z', note: 'Discussed FHA', isIncoming: false })
  })
  it('leaves contact_id null when personId is unknown or missing', () => {
    expect(mapActivity({ id: 9, personId: 999, created: 'x' }, 'note', contactIdByExternal).contact_id).toBe(null)
    expect(mapActivity({ id: 9, created: 'x' }, 'note', contactIdByExternal).contact_id).toBe(null)
  })
  it('resolves contact_id from a nested person object', () => {
    const row = mapActivity({ id: 10, person: { id: 501 }, created: 'x' }, 'note', contactIdByExternal)
    expect(row.contact_id).toBe('uuid-contact')
  })
  it('sets direction only for calls with a known direction', () => {
    expect(mapActivity({ id: 10, person: { id: 501 }, created: 'x' }, 'note', contactIdByExternal).direction).toBe(null)
    expect(mapActivity({ id: 11, personId: 501, created: 'x' }, 'call', contactIdByExternal).direction).toBe(null)
    expect(mapActivity({ id: 12, personId: 501, created: 'x', isIncoming: true }, 'call', contactIdByExternal).direction).toBe('inbound')
  })
})

describe('dedupeByExternalId', () => {
  it('keeps the first row per external_id so one upsert batch never repeats a key', () => {
    const rows = [
      { external_id: 'email-1', contact_id: 'a' },
      { external_id: 'call-2', contact_id: 'b' },
      { external_id: 'email-1', contact_id: 'c' },
    ]
    expect(dedupeByExternalId(rows)).toEqual([
      { external_id: 'email-1', contact_id: 'a' },
      { external_id: 'call-2', contact_id: 'b' },
    ])
  })
  it('passes a clean batch through unchanged', () => {
    const rows = [{ external_id: 'call-1' }, { external_id: 'note-1' }]
    expect(dedupeByExternalId(rows)).toEqual(rows)
  })
})

describe('email direction', () => {
  const mine = ['chandler@baywayhtx.com']
  it('reads the payload flag when FUB sends one', () => {
    expect(emailDirection({ isIncoming: true }, mine)).toBe('inbound')
    expect(emailDirection({ isIncoming: false }, mine)).toBe('outbound')
  })
  it('otherwise compares the sender with his addresses', () => {
    expect(emailDirection({ from: 'Marcus <marcus@gmail.com>' }, mine)).toBe('inbound')
    expect(emailDirection({ fromEmail: 'Chandler@BaywayHTX.com' }, mine)).toBe('outbound')
    expect(emailDirection({ from: { email: 'chandler@baywayhtx.com' } }, mine)).toBe('outbound')
    expect(emailDirection({}, mine)).toBeNull()
  })
  it('mapActivity sets direction on emails and texts', () => {
    const map = new Map([['42', 'c1']])
    expect(mapActivity({ id: 1, personId: 42, from: 'marcus@gmail.com', subject: 'W-2s' }, 'email', map, { myEmails: mine }).direction).toBe('inbound')
    expect(mapActivity({ id: 2, personId: 42, isIncoming: true, message: 'ok' }, 'text', map).direction).toBe('inbound')
  })
  it('reads his addresses from the secret', () => {
    expect(myEmailsFrom(() => 'A@x.com, b@y.com')).toEqual(['a@x.com', 'b@y.com'])
    expect(myEmailsFrom(() => undefined)).toEqual(['chandler@baywayhtx.com'])
  })
})

describe('email direction fails safe', () => {
  it('returns null without his addresses when the payload has no flag', () => {
    expect(emailDirection({ from: 'marcus@gmail.com' }, [])).toBeNull()
    expect(emailDirection({ from: 'marcus@gmail.com' })).toBeNull()
    expect(emailDirection({ isIncoming: true }, [])).toBe('inbound')
  })
  it('compares against his addresses lowercased and trimmed', () => {
    expect(emailDirection({ from: 'chandler@baywayhtx.com' }, [' Chandler@BaywayHTX.com '])).toBe('outbound')
  })
  it('texts take direction from the flag only, never a from field', () => {
    const map = new Map([['42', 'c1']])
    const mine = ['chandler@baywayhtx.com']
    expect(mapActivity({ id: 3, personId: 42, from: '+17135550100', message: 'hi' }, 'text', map, { myEmails: mine }).direction).toBeNull()
    expect(mapActivity({ id: 4, personId: 42, isIncoming: false, message: 'hi' }, 'text', map, { myEmails: mine }).direction).toBe('outbound')
  })
})

describe('emailPassPlan', () => {
  const NOW = new Date('2026-12-10T15:00:00Z').getTime()
  const c = (id) => ({ id, external_id: `x${id}` })
  const since = '2026-12-10T14:58:00Z'

  it('checks only recently touched contacts between wide passes', () => {
    const plan = emailPassPlan({ recent: [c(1)], active: [c(2)], withTasks: [c(3)], emailed: [], since, lastWideAt: '2026-12-10T14:50:00Z', now: NOW })
    expect(plan.wide).toBe(false)
    expect(plan.contacts).toEqual([{ ...c(1), since }])
  })
  it('every 15 minutes adds the board, open tasks and his recent emails, from the last wide pass', () => {
    const plan = emailPassPlan({ recent: [c(1)], active: [c(1), c(2)], withTasks: [c(3)], emailed: [c(4)], since, lastWideAt: '2026-12-10T14:40:00Z', now: NOW })
    expect(plan.wide).toBe(true)
    expect(plan.contacts.map((x) => [x.id, x.since])).toEqual([
      [1, '2026-12-10T14:40:00Z'],
      [2, '2026-12-10T14:40:00Z'],
      [3, '2026-12-10T14:40:00Z'],
      [4, '2026-12-10T14:40:00Z'],
    ])
  })
  it('the first wide pass reaches back 30 days; contacts without a FUB id are skipped', () => {
    const plan = emailPassPlan({ recent: [], active: [{ id: 9, external_id: null }, c(2)], withTasks: [], emailed: [], since, lastWideAt: null, now: NOW })
    expect(plan.contacts).toEqual([{ ...c(2), since: '2026-11-10T15:00:00.000Z' }])
  })
})

it('recognizes an email webhook event', () => {
  expect(isEmailEvent('emailsCreated')).toBe(true)
  expect(isEmailEvent('peopleUpdated')).toBe(false)
})
