// A call was logged somewhere (PostCallHost, the Dialer): Today clears that
// contact's call rows and shows the line ("Lee moved to nurture after 5
// tries."). Only sent after a save (ok or partial), never on an error.
export const CALL_LOGGED = 'call:logged'

export function announceCallLogged(contactId, line = null) {
  if (!contactId || typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(CALL_LOGGED, { detail: { contactId, line: line || null } }))
}

// fn({ contactId, line }) -> unsubscribe
export function onCallLogged(fn) {
  const on = (e) => fn(e.detail || {})
  window.addEventListener(CALL_LOGGED, on)
  return () => window.removeEventListener(CALL_LOGGED, on)
}
