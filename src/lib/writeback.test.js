// @vitest-environment jsdom
// invokeCrmAction's crm-action:done event carries the data fields plus which
// contact(s) the action was for, so open record pages can reload only for theirs.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ invoke: null }))
vi.mock('./supabase', () => ({ supabase: { functions: { invoke: (...a) => h.invoke(...a) } }, isDemoMode: false }))

const { invokeCrmAction } = await import('./writeback')

function capture() {
  const seen = []
  const f = (e) => seen.push(e.detail)
  window.addEventListener('crm-action:done', f)
  return { seen, off: () => window.removeEventListener('crm-action:done', f) }
}

beforeEach(() => {
  h.invoke = vi.fn()
})

describe('crm-action:done detail', () => {
  it('keeps the response fields and adds contact_id', async () => {
    h.invoke.mockResolvedValue({ data: { status: 'ok', results: [{ ok: true }] }, error: null })
    const c = capture()
    await invokeCrmAction({ action: 'add_note', contact_id: 'c1', payload: {} })
    c.off()
    expect(c.seen[0]).toMatchObject({ status: 'ok', results: [{ ok: true }], contact_id: 'c1', contact_ids: null })
  })

  it('adds contact_ids from the payload', async () => {
    h.invoke.mockResolvedValue({ data: { status: 'partial', results: [] }, error: null })
    const c = capture()
    await invokeCrmAction({ action: 'x', payload: { contact_ids: ['a', 'b'] } })
    c.off()
    expect(c.seen[0]).toMatchObject({ status: 'partial', contact_id: null, contact_ids: ['a', 'b'] })
  })

  it('has null ids when the request names no contact (complete_task)', async () => {
    h.invoke.mockResolvedValue({ data: { status: 'ok', results: [] }, error: null })
    const c = capture()
    await invokeCrmAction({ action: 'complete_task', task_id: 't', payload: {} })
    c.off()
    expect(c.seen[0].contact_id).toBeNull()
    expect(c.seen[0].contact_ids).toBeNull()
  })
})
