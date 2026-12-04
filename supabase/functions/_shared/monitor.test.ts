import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { monitored, parseDsn, reportEdgeError, stackFrames, REPORTED_HEADER } from './monitor.ts'
import { withCors } from './cors.ts'

const DSN = 'https://abc123@o42.ingest.us.sentry.io/777'
const withDsn = (send) => ({ env: (k) => (k === 'SENTRY_DSN' ? DSN : undefined), send })
const req = () => new Request('https://x.supabase.co/functions/v1/fub-sync', { method: 'POST' })

let logged
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => logged.mockRestore())

describe('parseDsn', () => {
  it('finds the envelope endpoint and public key', () => {
    expect(parseDsn(DSN)).toEqual({ dsn: DSN, key: 'abc123', endpoint: 'https://o42.ingest.us.sentry.io/api/777/envelope/' })
  })
  it('ignores a missing or broken DSN', () => {
    expect(parseDsn(undefined)).toBe(null)
    expect(parseDsn('not a url')).toBe(null)
    expect(parseDsn('https://o42.ingest.sentry.io/777')).toBe(null)
  })
})

describe('reportEdgeError', () => {
  it('only logs when no DSN is set', async () => {
    const send = vi.fn()
    expect(await reportEdgeError(new Error('boom'), {}, { env: () => undefined, send })).toBe(false)
    expect(send).not.toHaveBeenCalled()
    expect(logged).toHaveBeenCalled()
  })

  it('posts one Sentry envelope with the function, message and stack', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true })
    monitored('fub-sync', () => new Response('ok'))
    expect(await reportEdgeError(new Error('FUB 429'), { status: 429 }, withDsn(send))).toBe(true)
    const [url, init] = send.mock.calls[0]
    expect(url).toBe('https://o42.ingest.us.sentry.io/api/777/envelope/')
    expect(init.headers['x-sentry-auth']).toContain('sentry_key=abc123')
    const [head, item, event] = init.body.split('\n').map((l) => JSON.parse(l))
    expect(head.dsn).toBe(DSN)
    expect(item).toEqual({ type: 'event' })
    expect(event.event_id).toBe(head.event_id)
    expect(event.event_id).toMatch(/^[0-9a-f]{32}$/)
    expect(event.tags.function).toBe('fub-sync')
    expect(event.exception.values[0]).toMatchObject({ type: 'Error', value: 'FUB 429' })
    expect(event.exception.values[0].stacktrace.frames.length).toBeGreaterThan(0)
    expect(event.extra).toEqual({ status: 429 })
  })

  it("never fails the request when Sentry can't be reached", async () => {
    const send = vi.fn().mockRejectedValue(new Error('offline'))
    expect(await reportEdgeError(new Error('boom'), {}, withDsn(send))).toBe(false)
  })
})

describe('monitored', () => {
  it('passes a good answer through without reporting', async () => {
    const send = vi.fn()
    const res = await monitored('zoho-sync', () => new Response('fine'), withDsn(send))(req())
    expect(await res.text()).toBe('fine')
    expect(send).not.toHaveBeenCalled()
  })

  it('turns a throw into a generic 500 and reports the real error', async () => {
    const send = vi.fn().mockResolvedValue({})
    const res = await monitored('zoho-sync', () => {
      throw new Error('token sk_live_secret rejected')
    }, withDsn(send))(req())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ ok: false, error: 'internal error' })
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    const event = JSON.parse(send.mock.calls[0][1].body.split('\n')[2])
    expect(event.exception.values[0].value).toBe('token sk_live_secret rejected')
  })

  it('reports a 5xx the handler answered itself, with the start of its body', async () => {
    const send = vi.fn().mockResolvedValue({})
    const res = await monitored('gcal-push', () => new Response(JSON.stringify({ ok: false, error: 'Google said no' }), { status: 502 }), withDsn(send))(req())
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ ok: false, error: 'Google said no' })
    const event = JSON.parse(send.mock.calls[0][1].body.split('\n')[2])
    expect(event.exception.values[0].value).toBe('gcal-push answered 502')
    expect(event.extra.body).toContain('Google said no')
  })

  it('leaves 4xx alone: a refused caller is not a failure', async () => {
    const send = vi.fn()
    await monitored('fub-webhook', () => new Response('no', { status: 401 }), withDsn(send))(req())
    expect(send).not.toHaveBeenCalled()
  })

  it("reports withCors's caught throw once, and strips the marker header", async () => {
    // withCors reads SENTRY_DSN from the environment: none here, so it logs.
    const send = vi.fn()
    const handler = withCors(() => {
      throw new Error('boom')
    })
    const res = await monitored('fub-sync', handler, withDsn(send))(req())
    expect(res.status).toBe(500)
    expect(res.headers.has(REPORTED_HEADER)).toBe(false)
    expect(send).not.toHaveBeenCalled()
  })
})

describe('stackFrames', () => {
  it('reads V8 stack lines, oldest first, and marks library frames', () => {
    const frames = stackFrames(
      'Error: x\n    at run (file:///src/fub-sync/index.ts:42:7)\n    at https://esm.sh/@supabase/supabase-js@2.45.0/dist.js:1:2',
    )
    expect(frames).toEqual([
      { function: '?', filename: 'https://esm.sh/@supabase/supabase-js@2.45.0/dist.js', lineno: 1, colno: 2, in_app: false },
      { function: 'run', filename: 'file:///src/fub-sync/index.ts', lineno: 42, colno: 7, in_app: true },
    ])
  })
})
