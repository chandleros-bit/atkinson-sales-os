// Touch columns for every contact (migration 0085, v_contact_touches): the
// same expressions as v_lead_signals (0040) without its filters, so a snoozed,
// nurture or partner lead still gets its real last touch.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0085_contact_touches.sql', import.meta.url)), 'utf8')
// The SQL without comments, so prose can't satisfy (or fail) a check.
const code = sql.replace(/--.*$/gm, '')

const state = { demo: false, calls: [], rows: [], row: null, error: null }
vi.mock('./supabase', () => ({
  get isDemoMode() {
    return state.demo
  },
  supabase: {
    from: (table) => {
      const call = { table, ops: [] }
      state.calls.push(call)
      const q = {}
      for (const m of ['select', 'eq', 'order']) {
        q[m] = (...a) => {
          call.ops.push([m, ...a])
          return q
        }
      }
      q.range = async (...a) => {
        call.ops.push(['range', ...a])
        return { data: state.error ? null : state.rows, error: state.error }
      }
      q.maybeSingle = async () => {
        call.ops.push(['maybeSingle'])
        return { data: state.error ? null : state.row, error: state.error }
      }
      return q
    },
  },
}))

const { fetchTouches, fetchContactTouch, TOUCH_COLUMNS } = await import('./touches')

beforeEach(() => {
  state.demo = false
  state.calls = []
  state.rows = []
  state.row = null
  state.error = null
})

describe('migration 0085 (v_contact_touches)', () => {
  it('creates the view as the caller (RLS applies) and grants it to signed-in users only', () => {
    expect(code).toMatch(/create or replace view public\.v_contact_touches\s+with \(security_invoker = on\)/)
    expect(code).toMatch(/revoke all on public\.v_contact_touches from anon/)
    expect(code).toMatch(/grant select on public\.v_contact_touches to authenticated/)
  })

  it('returns id, business_id and the three touch columns', () => {
    const cols = code.match(/select\s+c\.id,\s*c\.business_id,([\s\S]*?)\bfrom contacts c/)[1]
    for (const col of ['last_outbound_at', 'last_inbound_at', 'crm_last_activity_at']) expect(cols.split(/[\s,.]+/)).toContain(col)
    expect(TOUCH_COLUMNS).toBe('id, business_id, last_outbound_at, last_inbound_at, crm_last_activity_at')
  })

  it('computes them exactly as v_lead_signals (0040)', () => {
    expect(code).toContain("(type = 'call' and direction = 'outbound') or type in ('note', 'appointment')")
    expect(code).toContain("max(occurred_at) filter (where type = 'call' and direction = 'inbound') as last_inbound_at")
    expect(code).toContain("c.raw->>'lastActivity' else c.raw->>'Last_Activity_Time'")
  })

  it('keeps every contact: no exclusion, snooze, partner or new-lead filter', () => {
    for (const word of ['is_excluded', 'snooze', 'is_partner', 'new_lead_days', 'is_active', 'priority_rules']) expect(code).not.toContain(word)
    // The only where (aggregate filters aside) is inside the activity aggregate.
    expect(code.replace(/filter\s*\(\s*where/g, '').match(/\bwhere\b/g)).toHaveLength(1)
    expect(code).toMatch(/where contact_id is not null/)
  })

  it('left joins the activities, so a contact with none is still a row', () => {
    expect(code).toMatch(/from contacts c\s+left join \(/)
    expect(code).not.toMatch(/\b(inner )?join\b(?<!left join)/)
  })

  it('indexes activities by contact for the aggregate and one-contact reads', () => {
    expect(code).toMatch(/create index if not exists activities_contact_id_occurred_at_idx\s+on public\.activities \(contact_id, occurred_at desc\)/)
  })
})

describe('fetchTouches', () => {
  it('pages every row of v_contact_touches by id', async () => {
    state.rows = [{ id: 'c1', business_id: 'bay', last_outbound_at: '2026-12-01T15:00:00Z', last_inbound_at: null, crm_last_activity_at: null }]
    const res = await fetchTouches()
    expect(res).toEqual({ data: state.rows, error: null })
    expect(state.calls[0].table).toBe('v_contact_touches')
    expect(state.calls[0].ops).toEqual([['select', TOUCH_COLUMNS], ['order', 'id'], ['range', 0, 999]])
  })

  it('reads one book when asked', async () => {
    for (const biz of ['bay', 'mpg']) {
      state.calls = []
      await fetchTouches(biz)
      expect(state.calls[0].ops).toEqual([['select', TOUCH_COLUMNS], ['order', 'id'], ['eq', 'business_id', biz], ['range', 0, 999]])
    }
  })

  it('reads both books for all, or anything else', async () => {
    for (const biz of [undefined, 'all', null, 'x']) {
      state.calls = []
      await fetchTouches(biz)
      expect(state.calls[0].ops).toEqual([['select', TOUCH_COLUMNS], ['order', 'id'], ['range', 0, 999]])
    }
  })

  it('hands back the error, not a short list', async () => {
    state.error = { message: 'relation "public.v_contact_touches" does not exist' }
    const res = await fetchTouches()
    expect(res.data).toBe(null)
    expect(res.error.message).toContain('v_contact_touches')
  })

  it('reads nothing in demo mode', async () => {
    state.demo = true
    expect(await fetchTouches()).toEqual({ data: [], error: null })
    expect(state.calls).toHaveLength(0)
  })
})

describe('fetchContactTouch', () => {
  it("reads one contact's row", async () => {
    state.row = { id: 'c1', business_id: 'bay', last_outbound_at: '2026-12-01T15:00:00Z', last_inbound_at: null, crm_last_activity_at: null }
    expect(await fetchContactTouch('c1')).toEqual({ data: state.row, error: null })
    expect(state.calls[0].table).toBe('v_contact_touches')
    expect(state.calls[0].ops).toEqual([['select', TOUCH_COLUMNS], ['eq', 'id', 'c1'], ['maybeSingle']])
  })

  it('reads nothing in demo mode', async () => {
    state.demo = true
    expect(await fetchContactTouch('c1')).toEqual({ data: null, error: null })
    expect(state.calls).toHaveLength(0)
  })
})
