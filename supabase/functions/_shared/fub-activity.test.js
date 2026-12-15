import { describe, it, expect } from 'vitest'
import { mapActivity, occurredAt, snippet, callDirection, dedupeByExternalId, emailDirection, emailFrom, myEmailsFrom, emailPassPlan, nextEmailPassState, failureSummary, isNotFoundError, wideBudgetSpent, EMAIL_PASS_BUDGET_MS, isEmailEvent } from './fub-activity.ts'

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
  const W = '2026-12-10T14:40:00Z'

  it('checks only recently touched contacts between wide passes', () => {
    const plan = emailPassPlan({ recent: [c(1)], active: [c(2)], withTasks: [c(3)], emailed: [], since, pass: { wide_at: '2026-12-10T14:50:00Z' }, now: NOW })
    expect(plan.wide).toBe(false)
    expect(plan.recent).toEqual([{ ...c(1), since }])
    expect(plan.wideQueue).toEqual([])
  })
  it('every 15 minutes adds the board, open tasks and his recent emails, from the last wide pass', () => {
    const plan = emailPassPlan({ recent: [c(1)], active: [c(1), c(2)], withTasks: [c(3)], emailed: [c(4)], since, pass: { wide_at: W }, now: NOW })
    expect(plan.wide).toBe(true)
    // recent contacts first (always fetched), reaching back to the last wide pass
    expect(plan.recent).toEqual([{ ...c(1), since: W }])
    // then the rest of the wide set, in id order, without repeating recent ones
    expect(plan.wideQueue.map((x) => [x.id, x.since])).toEqual([
      [2, W],
      [3, W],
      [4, W],
    ])
  })
  it('the first wide pass reaches back 30 days; contacts without a FUB id are skipped', () => {
    const plan = emailPassPlan({ recent: [], active: [{ id: 9, external_id: null }, c(2)], withTasks: [], emailed: [], since, pass: null, now: NOW })
    expect(plan.wideQueue).toEqual([{ ...c(2), since: '2026-11-10T15:00:00.000Z' }])
  })
  it('a wide round cut short resumes after its cursor, from the same wide_at', () => {
    const plan = emailPassPlan({ recent: [], active: [c('a'), c('b'), c('c'), c('d')], since, pass: { wide_at: W, cursor: 'b', round_at: '2026-12-10T14:58:00Z' }, now: NOW })
    expect(plan.wide).toBe(true)
    expect(plan.wideQueue.map((x) => [x.id, x.since])).toEqual([
      ['c', W],
      ['d', W],
    ])
  })
  it('a round still in progress stays wide even if wide_at is recent', () => {
    const plan = emailPassPlan({ recent: [], active: [c('a')], since, pass: { wide_at: '2026-12-10T14:59:00Z', cursor: null, round_at: '2026-12-10T14:59:00Z' }, now: NOW })
    expect(plan.wide).toBe(true)
  })
})

describe('nextEmailPassState', () => {
  const NOW = new Date('2026-12-10T15:00:00Z').getTime()
  const W = '2026-12-10T14:40:00Z'
  it('no change on a narrow run', () => {
    expect(nextEmailPassState({ prev: { wide_at: W }, wide: false, now: NOW })).toBeNull()
  })
  it('a finished clean round moves wide_at to when the round began', () => {
    expect(nextEmailPassState({ prev: { wide_at: W }, wide: true, now: NOW, finished: true, failed: false })).toEqual({ wide_at: '2026-12-10T15:00:00.000Z' })
    expect(nextEmailPassState({ prev: { wide_at: W, cursor: 'b', round_at: '2026-12-10T14:56:00Z' }, wide: true, now: NOW, finished: true, failed: false })).toEqual({ wide_at: '2026-12-10T14:56:00Z' })
  })
  it('a round out of time keeps wide_at and saves where it got to', () => {
    expect(nextEmailPassState({ prev: { wide_at: W }, wide: true, now: NOW, finished: false, lastId: 'b' })).toEqual({ wide_at: W, cursor: 'b', round_at: '2026-12-10T15:00:00.000Z' })
    // nothing fetched this run: the cursor stays where it was
    expect(nextEmailPassState({ prev: { wide_at: W, cursor: 'b', round_at: '2026-12-10T14:56:00Z' }, wide: true, now: NOW, finished: false, lastId: null })).toEqual({ wide_at: W, cursor: 'b', round_at: '2026-12-10T14:56:00Z' })
  })
  it('a round with a failed contact does not move wide_at; the next round starts over', () => {
    const mid = nextEmailPassState({ prev: { wide_at: W }, wide: true, now: NOW, finished: false, lastId: 'b', failed: true })
    expect(mid).toEqual({ wide_at: W, cursor: 'b', round_at: '2026-12-10T15:00:00.000Z', failed: true })
    expect(nextEmailPassState({ prev: mid, wide: true, now: NOW + 60_000, finished: true, failed: false })).toEqual({ wide_at: W })
    expect(nextEmailPassState({ prev: { wide_at: null }, wide: true, now: NOW, finished: true, failed: true })).toEqual({ wide_at: null })
  })
})

it('summarizes failed contacts in one line', () => {
  expect(failureSummary([])).toBeNull()
  expect(failureSummary([new Error('FUB GET /emails -> 500'), new Error('x')])).toBe('email: 2 contacts failed (FUB GET /emails -> 500)')
  expect(failureSummary([new Error('FUB GET /textMessages -> 400')], 'text')).toBe('text: 1 contact failed (FUB GET /textMessages -> 400)')
})

it('recognizes an email webhook event', () => {
  expect(isEmailEvent('emailsCreated')).toBe(true)
  expect(isEmailEvent('peopleUpdated')).toBe(false)
})

it('a person gone from FUB (404) is nothing to fetch, other errors are failures', () => {
  expect(isNotFoundError(new Error('FUB GET /emails -> 404: {"errorMessage":"Not found"}'))).toBe(true)
  expect(isNotFoundError(new Error('FUB GET /emails -> 500: oops'))).toBe(false)
  expect(isNotFoundError(new Error('FUB GET /emails -> 429: slow down'))).toBe(false)
  expect(isNotFoundError(new Error('network down'))).toBe(false)
  expect(isNotFoundError(null)).toBe(false)
})

it('a wide round always gets at least one fetch per run, then stops at the budget', () => {
  expect(wideBudgetSpent(0, EMAIL_PASS_BUDGET_MS + 30_000)).toBe(false)
  expect(wideBudgetSpent(1, EMAIL_PASS_BUDGET_MS + 30_000)).toBe(true)
  expect(wideBudgetSpent(5, EMAIL_PASS_BUDGET_MS - 1)).toBe(false)
  expect(wideBudgetSpent(5, EMAIL_PASS_BUDGET_MS)).toBe(true)
})

describe('FUB email status (live payload shape)', () => {
  const map = new Map([['42', 'c-42']])
  const base = { personId: 42, addresses: { from: [], to: ['x@y.com'], cc: [], bcc: [] }, actionPlanId: null }
  const received = { ...base, id: 1, status: 'Received', subject: 'W-2s', bodyExcerpt: 'attached' }
  const drip = { ...base, id: 2, status: 'Sent', subject: 'Checking in', bodyExcerpt: 'hi', actionPlanId: 5, emailTemplateId: 9 }
  const failed = { ...base, id: 3, status: 'Failed', subject: 'Bounced' }

  it('reads direction from status, case-insensitively', () => {
    expect(emailDirection(received, [])).toBe('inbound')
    expect(emailDirection(drip, [])).toBe('outbound')
    expect(emailDirection(failed, ['chandler@baywayhtx.com'])).toBeNull()
    expect(emailDirection({ status: 'received' }, [])).toBe('inbound')
    expect(emailDirection({ status: 'SENT' }, [])).toBe('outbound')
  })
  it('status wins over flags and the sender', () => {
    expect(emailDirection({ status: 'Received', isIncoming: false }, [])).toBe('inbound')
    expect(emailDirection({ status: 'Failed', isIncoming: true }, [])).toBeNull()
  })
  it('emailFrom reads addresses.from[0] as a string or an object', () => {
    expect(emailFrom({ addresses: { from: ['Marcus <m@gmail.com>'] } })).toBe('m@gmail.com')
    expect(emailFrom({ addresses: { from: [{ email: 'M@Gmail.com' }] } })).toBe('m@gmail.com')
    expect(emailFrom({ addresses: { from: [] } })).toBe('')
  })
  it('falls back to the sender when there is no status', () => {
    const rec = { addresses: { from: ['chandler@baywayhtx.com'] } }
    expect(emailDirection(rec, ['chandler@baywayhtx.com'])).toBe('outbound')
  })
  it('mapActivity keeps the subject in notes and the right direction', () => {
    const r = mapActivity(received, 'email', map)
    expect(r.notes).toBe('W-2s')
    expect(r.direction).toBe('inbound')
    expect(r.contact_id).toBe('c-42')
    expect(mapActivity(drip, 'email', map).direction).toBe('outbound')
    expect(mapActivity(drip, 'email', map).notes).toBe('Checking in')
    expect(mapActivity(failed, 'email', map).direction).toBeNull()
  })
})

describe('bot-draft notes', () => {
  it('stores a bot-draft note as bot_note, keeping the note- id', () => {
    const row = mapActivity({ id: 777, personId: 42, body: '[CA bot draft]\nbot: quiet_followup\n---\nHi' }, 'note', new Map([['42', 'c1']]))
    expect(row).toMatchObject({ type: 'bot_note', external_id: 'note-777', contact_id: 'c1' })
    expect(mapActivity({ id: 778, personId: 42, body: 'Called' }, 'note', new Map()).type).toBe('note')
    expect(mapActivity({ id: 779, personId: 42, body: '\n\n[CA bot draft]\nbot: x\n---\nHi' }, 'note', new Map()).type).toBe('bot_note')
    expect(mapActivity({ id: 780, personId: 42, body: 'fyi\n[CA bot draft]' }, 'note', new Map()).type).toBe('note')
  })
})

describe('enrich notes', () => {
  it('stores a [CA enrich] note as bot_note too', () => {
    const body = '[CA enrich]\nstatus: matched\nchecked: 2026-12-15\n---\nfound'
    expect(mapActivity({ id: 801, personId: 42, body }, 'note', new Map([['42', 'c1']]))).toMatchObject({ type: 'bot_note', external_id: 'note-801', contact_id: 'c1' })
    expect(mapActivity({ id: 802, personId: 42, body: '<p>[CA enrich]</p><p>status: matched</p>' }, 'note', new Map()).type).toBe('bot_note')
    expect(mapActivity({ id: 803, personId: 42, body: 'fyi\n[CA enrich]' }, 'note', new Map()).type).toBe('note')
  })
})
