import { describe, it, expect, vi, beforeEach } from 'vitest'

let BLOCKS
let READ_ERROR
let writes
vi.mock('./supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (table) => {
      const q = {}
      let patch = null
      let id = null
      for (const m of ['select', 'gte', 'lt', 'order', 'limit']) q[m] = () => q
      q.update = (p) => { patch = p; return q }
      q.eq = (c, v) => { if (c === 'id') id = v; return q }
      q.then = (ok) => {
        if (patch) writes.push({ table, id, ...patch })
        return Promise.resolve(patch ? { error: null } : { data: BLOCKS, error: READ_ERROR }).then(ok)
      }
      return q
    },
  },
}))
globalThis.window ??= { dispatchEvent: vi.fn(), addEventListener() {}, removeEventListener() {} }
globalThis.CustomEvent ??= class { constructor(type) { this.type = type } }
const { markCalled } = await import('./callBlocksData')

const NOW = new Date('2026-12-22T10:00:00').getTime()
const block = (id, startMin, status = 'planned', itemStatus = 'queued') => ({
  id, status, starts_at: new Date(NOW + startMin * 60_000).toISOString(), duration_min: 60, items: [{ id: `${id}-i`, contact_id: 'c1', status: itemStatus }],
})
beforeEach(() => {
  writes = []
  READ_ERROR = null
})

describe('markCalled', () => {
  it('ticks off the running block and takes them off a later one', async () => {
    BLOCKS = [block('past', -120), block('ended', -10, 'done'), block('run', -10), block('later', 60), block('handled', -5, 'planned', 'skipped')]
    await markCalled('c1', 'voicemail', NOW)
    expect(writes).toEqual([
      { table: 'call_block_items', id: 'run-i', status: 'done', outcome: 'voicemail' },
      { table: 'call_block_items', id: 'later-i', status: 'removed' },
    ])
  })
  it('does nothing for someone on no block, or before the migration, and passes on a real failure', async () => {
    BLOCKS = [block('run', -10)]
    await markCalled('other', 'talked', NOW)
    BLOCKS = null
    READ_ERROR = { message: "Could not find the table 'public.call_blocks' in the schema cache" }
    await markCalled('c1', 'talked', NOW)
    expect(writes).toEqual([])
    READ_ERROR = { message: 'timeout' }
    await expect(markCalled('c1', 'talked', NOW)).rejects.toMatchObject({ message: 'timeout' })
  })
})
