// Links people type in (a lender's portal URL) end up in <a href>. A
// `javascript:` or `data:` value there runs script in the signed-in session
// when clicked, so only http(s) links are rendered or saved.

// Browsers drop tabs and newlines inside a URL, so a scheme split by a newline
// still runs: a value holding any of them is refused outright.
const WEB = /^https?:\/\/\S/i
const CONTROL = /[\t\n\r]/

// The href to render, or null when the value isn't a web link.
export function safeHref(value) {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return !CONTROL.test(v) && WEB.test(v) ? v : null
}

// For forms: a bare domain gets https://; anything else that isn't a web link
// comes back as an error to show beside the field.
export function normalizeWebUrl(value) {
  const v = String(value ?? '').trim()
  if (!v) return { url: null }
  if (safeHref(v)) return { url: v }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && /^[^\s/]+\.[^\s/]+(\/\S*)?$/.test(v)) return { url: `https://${v}` }
  return { error: 'Enter a web link that starts with https://' }
}
