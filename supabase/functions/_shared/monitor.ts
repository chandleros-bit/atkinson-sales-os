// Error reporting for every edge function. Each index.ts starts with
//
//   serveMonitored('fub-sync', async (req) => { ... })
//
// instead of Deno.serve(...). A handler that throws, or answers 5xx, is sent to
// Sentry when the SENTRY_DSN function secret is set; without it the error is
// only logged, as before. A thrown error becomes a generic 500 so no caller
// sees internals (the detail goes to the log and to Sentry).
//
// No Sentry SDK: one POST to Sentry's envelope endpoint, at most 2 s, and a
// failed report never fails the request.

let fnName = 'edge-function'
// withCors (cors.ts) reports the errors it catches itself and marks its 500
// with this header, so the wrapper doesn't send the same failure twice.
export const REPORTED_HEADER = 'x-error-reported'
const ERROR_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'content-type': 'application/json',
}
const SEND_TIMEOUT_MS = 2000
const BODY_CHARS = 300

type Env = (key: string) => string | undefined
type Send = (url: string, init: RequestInit) => Promise<unknown>
export type MonitorDeps = { env?: Env; send?: Send }

const denoEnv: Env = (k) => (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(k)

export function parseDsn(dsn: string | undefined) {
  if (!dsn) return null
  try {
    const u = new URL(dsn)
    const projectId = u.pathname.replace(/^\/+|\/+$/g, '')
    if (!u.username || !projectId) return null
    return { dsn, key: u.username, endpoint: `${u.protocol}//${u.host}/api/${projectId}/envelope/` }
  } catch {
    return null
  }
}

// "    at handler (file:///…/index.ts:42:7)" → Sentry frames, oldest first.
export function stackFrames(stack: string | undefined) {
  const frames = []
  for (const line of String(stack || '').split('\n')) {
    const m = line.match(/^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/)
    if (m) frames.push({ function: m[1] || '?', filename: m[2], lineno: Number(m[3]), colno: Number(m[4]), in_app: !/node_modules|esm\.sh|deno\.land/.test(m[2]) })
  }
  return frames.reverse()
}

export function buildEvent(err: unknown, extra: Record<string, unknown>, now = new Date()) {
  const e = err instanceof Error ? err : new Error(String(err))
  return {
    event_id: crypto.randomUUID().replace(/-/g, ''),
    timestamp: now.toISOString(),
    platform: 'javascript',
    level: 'error',
    environment: 'production',
    server_name: fnName,
    tags: { function: fnName, runtime: 'supabase-edge' },
    exception: { values: [{ type: e.name || 'Error', value: e.message, stacktrace: { frames: stackFrames(e.stack) } }] },
    extra,
  }
}

export function envelope(event: ReturnType<typeof buildEvent>, dsn: string) {
  return [JSON.stringify({ event_id: event.event_id, sent_at: event.timestamp, dsn }), JSON.stringify({ type: 'event' }), JSON.stringify(event)].join('\n')
}

// Logs the error, and sends it to Sentry when SENTRY_DSN is set. Resolves to
// whether Sentry took it; never throws.
export async function reportEdgeError(err: unknown, extra: Record<string, unknown> = {}, deps: MonitorDeps = {}) {
  console.error(`[${fnName}] failed`, err, extra)
  const env = deps.env ?? denoEnv
  const target = parseDsn(env('SENTRY_DSN'))
  if (!target) return false
  const send = deps.send ?? ((url, init) => fetch(url, init))
  const event = buildEvent(err, extra)
  try {
    await Promise.race([
      send(target.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-sentry-envelope',
          'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${target.key}, sentry_client=atkinson-sales-os-edge/1.0`,
        },
        body: envelope(event, target.dsn),
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('sentry timeout')), SEND_TIMEOUT_MS)),
    ])
    return true
  } catch (sendErr) {
    console.error(`[${fnName}] couldn't report to Sentry`, sendErr)
    return false
  }
}

export function monitored(name: string, handler: (req: Request) => Response | Promise<Response>, deps: MonitorDeps = {}) {
  fnName = name
  return async (req: Request): Promise<Response> => {
    let res: Response
    try {
      res = await handler(req)
    } catch (err) {
      await reportEdgeError(err, { method: req.method }, deps)
      return new Response(JSON.stringify({ ok: false, error: 'internal error' }), { status: 500, headers: ERROR_HEADERS })
    }
    if (res.headers.has(REPORTED_HEADER)) {
      const headers = new Headers(res.headers)
      headers.delete(REPORTED_HEADER)
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
    }
    if (res.status >= 500) {
      // The handler caught its own failure and answered 5xx: still a failure.
      const body = await res.clone().text().catch(() => '')
      await reportEdgeError(new Error(`${name} answered ${res.status}`), { method: req.method, status: res.status, body: body.slice(0, BODY_CHARS) }, deps)
    }
    return res
  }
}

export function serveMonitored(name: string, handler: (req: Request) => Response | Promise<Response>) {
  Deno.serve(monitored(name, handler))
}
