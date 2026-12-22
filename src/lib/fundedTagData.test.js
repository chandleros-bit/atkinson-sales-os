import { describe, it, expect, vi, beforeEach } from 'vitest'

let replies, filters
const query = (table) => {
  const q = {}
  for (const m of ['select', 'eq', 'in', 'gte', 'order', 'range', 'limit', 'maybeSingle']) q[m] = (...a) => { filters.push([table, m, ...a]); return q }
  q.then = (ok, no) => Promise.resolve(replies[table] ?? { data: [], error: null }).then(ok, no)
  return q
}
vi.mock('./supabase', () => ({ isDemoMode: false, supabase: { from: (t) => query(t) } }))
let crm
vi.mock('./writeback', () => ({ invokeCrmAction: vi.fn(async () => crm) }))
const { tagFundedBorrowers, whoToTag, fundedTagNote, fundedTagWarning } = await import('./fundedTagData')
const { resetStops } = await import('./textStops')
const { invokeCrmAction } = await import('./writeback')

const NOW = new Date('2026-12-21T16:00:00Z')
const ok = (data) => ({ data, error: null })

beforeEach(() => {
  filters = []
  crm = { status: 'ok', results: [{ step: 'add_tag', ok: true }] }
  replies = {
    settings: ok(null),
    loan_milestones: ok([{ id: 'm1', loan_id: 'l1' }]),
    loans: ok([{ id: 'l1', business_id: 'bay', contact_id: 'c1', scenario_auto: false, scenario_override: null }]),
    contacts: ok([{ id: 'c1', phone: '7135550142', source_crm: 'fub' }]),
  }
  resetStops()
  invokeCrmAction.mockClear()
})

describe('tagFundedBorrowers', () => {
  it('tags a borrower funded in the last 14 days', async () => {
    expect(await tagFundedBorrowers(NOW)).toMatchObject({ tagged: 1, failed: 0 })
    expect(invokeCrmAction.mock.calls[0][0]).toMatchObject({ action: 'add_tag', contact_id: 'c1', payload: { tag: 'CA Just Closed' } })
    expect(filters).toContainEqual(['loan_milestones', 'eq', 'milestone_key', 'funded'])
    expect(filters).toContainEqual(['loan_milestones', 'gte', 'reached_at', '2026-12-07T16:00:00.000Z'])
  })
  it('never tags twice from here, but tries again after a failure', async () => {
    const past = (status) => ok([{ id: 'a', contact_id: 'c1', action: 'add_tag', status, request: { payload: { tag: 'CA Just Closed' } } }])
    replies.crm_actions = past('ok')
    expect(await tagFundedBorrowers(NOW)).toMatchObject({ tagged: 0 })
    expect(invokeCrmAction).not.toHaveBeenCalled()
    replies.crm_actions = past('error')
    expect(await tagFundedBorrowers(NOW)).toMatchObject({ tagged: 1 })
  })
  it("leaves out the STOP list, and tags no one when it can't be read", async () => {
    replies.text_stops = ok([{ phone_digits: '7135550142', contact_id: null }])
    expect(await tagFundedBorrowers(NOW)).toMatchObject({ tagged: 0, stopped: 1 })
    replies.text_stops = { data: null, error: { code: '500', message: 'boom' } }
    await expect(tagFundedBorrowers(NOW)).rejects.toThrow('boom')
    expect(invokeCrmAction).not.toHaveBeenCalled()
  })
  it('is off with its switch', async () => {
    replies.settings = ok({ value: false })
    expect(await tagFundedBorrowers(NOW)).toMatchObject({ tagged: 0 })
    expect(invokeCrmAction).not.toHaveBeenCalled()
  })
  it('reports a failure, and does not count someone who had the tag', async () => {
    crm = { status: 'error', error: 'down' }
    expect(await tagFundedBorrowers(NOW)).toMatchObject({ tagged: 0, failed: 1, error: expect.stringContaining('down') })
    crm = { status: 'ok', results: [{ step: 'add_tag', ok: true, existing: true }] }
    expect(await tagFundedBorrowers(NOW)).toMatchObject({ tagged: 0, failed: 0 })
  })
})

describe('whoToTag', () => {
  it('one tag per person; skips scenarios and MPG; counts loans with no FUB contact', () => {
    const loan = (over) => ({ business_id: 'bay', contact_id: 'c1', scenario_auto: false, scenario_override: null, ...over })
    expect(whoToTag({
      loans: [loan(), loan(), loan({ contact_id: 'c2', scenario_auto: true }), loan({ contact_id: 'c2', business_id: 'mpg' }), loan({ contact_id: null })],
      contacts: [{ id: 'c1', source_crm: 'fub' }, { id: 'c2', source_crm: 'fub' }],
      done: new Set(), stopped: () => false,
    })).toEqual({ ids: ['c1'], unmatched: 1, stopped: 0 })
  })
})

describe('messages', () => {
  it('says what happened, or nothing', () => {
    expect(fundedTagNote({})).toBeNull()
    expect(fundedTagNote({ tagged: 2, unmatched: 1 })).toBe('2 borrowers tagged CA Just Closed in FollowUpBoss. 1 funded loan has no FollowUpBoss contact, so no tag')
    expect(fundedTagWarning({ failed: 0 })).toBeNull()
  })
})
