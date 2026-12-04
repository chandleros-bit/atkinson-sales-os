// One place every caught crash goes (ErrorBoundary and anything else that
// catches). It always logs to the console. With VITE_SENTRY_DSN set at build
// time, startMonitoring() loads the Sentry SDK after the app is up and sends
// crashes there too, including uncaught errors and rejected promises.
//
// The SDK is a separate file loaded on demand, so the first paint doesn't wait
// for it; anything reported before it arrives is held and sent once it does.
//
// Privacy: no default PII (no IP, no cookies), no console breadcrumbs (they can
// hold row data), and request URLs lose their query strings (Supabase filters
// carry names and ids). No session replay, no performance tracing.
import { isDemoMode } from './supabase'

const HOLD_MAX = 20
const held = []
let sentry = null

function send(error, context = {}) {
  const { componentStack, scope, ...rest } = context
  sentry.withScope((s) => {
    if (scope) s.setTag('scope', scope)
    if (Object.keys(rest).length) s.setContext('app', rest)
    if (componentStack) s.setContext('react', { componentStack })
    sentry.captureException(error)
  })
}

export function reportError(error, context = {}) {
  if (typeof console !== 'undefined') console.error('[crash]', error, context)
  if (sentry) send(error, context)
  else if (held.length < HOLD_MAX) held.push([error, context])
}

const stripQuery = (url) => (typeof url === 'string' ? url.split('?')[0] : url)

export function scrubBreadcrumb(crumb) {
  if (crumb.category === 'console') return null
  if (crumb.data) {
    for (const k of ['url', 'from', 'to']) if (crumb.data[k]) crumb.data[k] = stripQuery(crumb.data[k])
  }
  return crumb
}

export function scrubEvent(event) {
  if (event.request?.url) event.request.url = stripQuery(event.request.url)
  if (event.request?.query_string) delete event.request.query_string
  return event
}

// Noise a browser throws that says nothing about the app.
const IGNORE = [/ResizeObserver loop/, /^Non-Error promise rejection captured/]

/* global __APP_ENV__, __APP_RELEASE__ */
const APP_ENV = typeof __APP_ENV__ === 'undefined' ? 'development' : __APP_ENV__
const APP_RELEASE = typeof __APP_RELEASE__ === 'undefined' ? undefined : __APP_RELEASE__

// Called once from main.jsx. Resolves to whether Sentry is on.
export async function startMonitoring({ dsn = import.meta.env.VITE_SENTRY_DSN, demo = isDemoMode, load = () => import('./sentryClient') } = {}) {
  if (!dsn || demo || sentry) return false
  // Until the SDK is in, hold uncaught errors the same way.
  const onError = (e) => reportError(e.error || new Error(e.message || 'Script error'), { scope: 'window' })
  const onRejection = (e) => reportError(e.reason instanceof Error ? e.reason : new Error(String(e.reason)), { scope: 'promise' })
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  try {
    const S = await load()
    S.init({
      dsn,
      environment: APP_ENV,
      release: APP_RELEASE,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      ignoreErrors: IGNORE,
      beforeBreadcrumb: scrubBreadcrumb,
      beforeSend: scrubEvent,
    })
    sentry = S
    for (const [error, context] of held.splice(0)) send(error, context)
    return true
  } catch (e) {
    console.error("Couldn't start error monitoring", e)
    return false
  } finally {
    // The SDK has its own handlers now (or never loaded): stop holding.
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}

// For tests.
export function _resetMonitoring() {
  sentry = null
  held.length = 0
}
