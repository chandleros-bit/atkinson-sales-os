// A call was logged somewhere (PostCallHost, the Dialer): Today clears that
// contact's call rows and shows the line ("Lee moved to nurture after 5
// tries."), and a running call block ticks them off (CallBlockHost). outcome:
// the outcomes.js key. Only sent after a save (ok or partial), never on an error.
export const CALL_LOGGED = 'call:logged'

export function announceCallLogged(contactId, line = null, outcome = null) {
  if (!contactId || typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(CALL_LOGGED, { detail: { contactId, line: line || null, outcome } }))
}

// fn({ contactId, line, outcome }) -> unsubscribe
export function onCallLogged(fn) {
  const on = (e) => fn(e.detail || {})
  window.addEventListener(CALL_LOGGED, on)
  return () => window.removeEventListener(CALL_LOGGED, on)
}
