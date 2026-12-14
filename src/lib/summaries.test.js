// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'

const invoke = vi.fn()
vi.mock('./supabase', () => ({ supabase: { functions: { invoke: (...a) => invoke(...a) } }, isDemoMode: false }))
import { refreshSummary } from './summaries'

describe('refreshSummary', () => {
  beforeEach(() => invoke.mockReset())
  it('announces the refresh only when the call succeeded', async () => {
    const seen = vi.fn()
    window.addEventListener('summary:refreshed', seen)
    invoke.mockResolvedValueOnce({ data: { ok: true }, error: null })
    await refreshSummary('c1', 'owner')
    expect(invoke).toHaveBeenCalledWith('where-it-stands', { body: { contact_id: 'c1' } })
    expect(seen).toHaveBeenCalledTimes(1)
    invoke.mockResolvedValueOnce({ data: null, error: new Error('boom') })
    await refreshSummary('c1', 'owner')
    invoke.mockRejectedValueOnce(new Error('net'))
    await refreshSummary('c1', 'owner')
    expect(seen).toHaveBeenCalledTimes(1)
    window.removeEventListener('summary:refreshed', seen)
  })
  it('skips the assistant and a missing id', async () => {
    await refreshSummary('c1', 'assistant')
    await refreshSummary(null, 'owner')
    expect(invoke).not.toHaveBeenCalled()
  })
})
