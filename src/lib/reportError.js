// One place every caught crash goes. Today it writes to the console; an error
// monitor (Sentry or similar) plugs in here later without touching callers.
export function reportError(error, context = {}) {
  if (typeof console !== 'undefined') console.error('[crash]', error, context)
}
