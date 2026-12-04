// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('./supabase', () => ({ isDemoMode: false, supabase: null }))
const { reportError, startMonitoring, scrubBreadcrumb, scrubEvent, _resetMonitoring } = await import('./reportError')

function fakeSentry() {
  const scope = { setTag: vi.fn(), setContext: vi.fn() }
  return {
    scope,
    init: vi.fn(),
    captureException: vi.fn(),
    withScope: vi.fn((fn) => fn(scope)),
  }
}

let quiet
beforeEach(() => {
  _resetMonitoring()
  quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => quiet.mockRestore())

describe('error monitoring', () => {
  it('stays off without a DSN, and in demo mode', async () => {
    const load = vi.fn()
    expect(await startMonitoring({ dsn: '', load })).toBe(false)
    expect(await startMonitoring({ dsn: 'https://k@o1.ingest.sentry.io/2', demo: true, load })).toBe(false)
    expect(load).not.toHaveBeenCalled()
    reportError(new Error('still logged'))
    expect(quiet).toHaveBeenCalled()
  })

  it('sends what was reported before the SDK arrived, then reports directly', async () => {
    const S = fakeSentry()
    const early = new Error('early crash')
    reportError(early, { scope: 'page', path: '/pipeline', componentStack: '\n  at Pipeline' })
    expect(await startMonitoring({ dsn: 'https://k@o1.ingest.sentry.io/2', load: async () => S })).toBe(true)

    const opts = S.init.mock.calls[0][0]
    expect(opts).toMatchObject({ dsn: 'https://k@o1.ingest.sentry.io/2', sendDefaultPii: false, tracesSampleRate: 0 })
    expect(S.captureException).toHaveBeenCalledWith(early)
    expect(S.scope.setTag).toHaveBeenCalledWith('scope', 'page')
    expect(S.scope.setContext).toHaveBeenCalledWith('app', { path: '/pipeline' })
    expect(S.scope.setContext).toHaveBeenCalledWith('react', { componentStack: '\n  at Pipeline' })

    const later = new Error('later crash')
    reportError(later)
    expect(S.captureException).toHaveBeenLastCalledWith(later)
  })

  it('holds an uncaught error thrown while the SDK is still loading', async () => {
    const S = fakeSentry()
    let finish
    const loading = startMonitoring({ dsn: 'https://k@o1.ingest.sentry.io/2', load: () => new Promise((r) => (finish = r)) })
    const boom = new Error('during load')
    window.dispatchEvent(new ErrorEvent('error', { error: boom, message: 'during load' }))
    finish(S)
    await loading
    expect(S.captureException).toHaveBeenCalledWith(boom)
  })

  it('keeps going when the SDK fails to load', async () => {
    expect(await startMonitoring({ dsn: 'https://k@o1.ingest.sentry.io/2', load: () => Promise.reject(new Error('blocked')) })).toBe(false)
  })
})

describe('scrubbing', () => {
  it('drops console breadcrumbs and query strings', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'row: Ana Inbound' })).toBe(null)
    expect(
      scrubBreadcrumb({ category: 'fetch', data: { url: 'https://x.supabase.co/rest/v1/contacts?name=ilike.*ana*&select=*' } }).data.url,
    ).toBe('https://x.supabase.co/rest/v1/contacts')
    expect(scrubBreadcrumb({ category: 'navigation', data: { from: '/contacts?q=ana', to: '/pipeline' } }).data).toEqual({ from: '/contacts', to: '/pipeline' })
  })

  it("strips the page's query string from the event", () => {
    const e = scrubEvent({ request: { url: 'https://os.app/contacts?q=ana', query_string: 'q=ana' } })
    expect(e.request).toEqual({ url: 'https://os.app/contacts' })
  })
})
