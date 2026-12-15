import { describe, it, expect, vi } from 'vitest'

const writes = []
vi.mock('./supabase', () => ({
  isDemoMode: false,
  supabase: { from: (t) => ({ upsert: async (row, opts) => (writes.push({ t, row, opts }), { error: null }) }) },
}))
const { isAutomated, repliesFrom, agoText, markReplyDone, DONE_UNTIL } = await import('./replies')
const { isSnoozed } = await import('./snooze')

const NOW = new Date('2026-12-10T16:00:00Z').getTime()
const row = (o = {}) => ({
  id: 'e1', contact_id: 'c1', business_id: 'bay', occurred_at: '2026-12-10T15:00:00Z', subject: 'W-2s',
  from_email: 'marcus@gmail.com', body: '\nHere they are.\nThanks', name: 'Marcus Ramirez', email: 'marcus@gmail.com', ...o,
})

describe('isAutomated', () => {
  it('blocks the built-in words in the sender name', () => {
    expect(isAutomated('noreply@arive.com')).toBe(true)
    expect(isAutomated('no-reply@x.com')).toBe(true)
    expect(isAutomated('notifications@lender.com')).toBe(true)
    expect(isAutomated('mailer-daemon@googlemail.com')).toBe(true)
    expect(isAutomated('marcus@gmail.com')).toBe(false)
  })
  it('blocks his own list: full addresses and @domains', () => {
    expect(isAutomated('updates@titleco.com', ['@titleco.com'])).toBe(true)
    expect(isAutomated('desk@uwm.com', ['desk@uwm.com'])).toBe(true)
    expect(isAutomated('marcus@gmail.com', ['@titleco.com'])).toBe(false)
  })
  it('matches a "Name <address>" sender too', () => {
    expect(isAutomated('Title Co <updates@titleco.com>', ['@titleco.com'])).toBe(true)
    expect(isAutomated('UWM Desk <desk@uwm.com>', ['desk@uwm.com'])).toBe(true)
  })
})

describe('repliesFrom', () => {
  it('shapes rows for Today, oldest first, without automated senders', () => {
    const out = repliesFrom([row({ id: 'e2', occurred_at: '2026-12-10T15:30:00Z' }), row(), row({ id: 'e3', from_email: 'noreply@arive.com' })], { now: NOW })
    expect(out.map((r) => r.id)).toEqual(['e1', 'e2'])
    expect(out[0]).toMatchObject({ contact_id: 'c1', name: 'Marcus Ramirez', email: 'marcus@gmail.com', subject: 'W-2s', why: 'Here they are.', sub: 'emailed 1 hour ago' })
  })
  it('falls back to the subject when there is no body', () => {
    expect(repliesFrom([row({ body: '' })], { now: NOW })[0].why).toBe('W-2s')
  })
})

describe('agoText', () => {
  it('reads like a person would say it', () => {
    expect(agoText('2026-12-10T15:55:00Z', NOW)).toBe('emailed 5 minutes ago')
    expect(agoText('2026-12-10T13:00:00Z', NOW)).toBe('emailed 3 hours ago')
    expect(agoText('2026-12-08T13:00:00Z', NOW)).toBe('emailed 2 days ago')
    expect(agoText('2026-12-10T15:59:00Z', NOW)).toBe('emailed 1 minute ago')
  })
})

describe('markReplyDone', () => {
  it('keeps that email out for good; a new email has its own key', async () => {
    await markReplyDone({ key: 'reply:e1' })
    expect(writes[0]).toMatchObject({ t: 'queue_snoozes', row: { item_key: 'reply:e1', until: DONE_UNTIL }, opts: { onConflict: 'user_id,item_key' } })
    expect(typeof writes[0].row.updated_at).toBe('string')
    expect(writes[0].row.count).toBe(1)
    expect(isSnoozed({ until: DONE_UNTIL }, NOW)).toBe(true)
  })
})
