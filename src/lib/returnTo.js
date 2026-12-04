// Where to go after signing in. Protected sends you to /login with the page
// you asked for in router state; Login sends you back there.
//
// Only an in-app path is allowed: it must start with one "/" (so not
// "//evil.example" or "/\evil.example", which browsers read as another site)
// and must not be a sign-in screen, which would loop.
const AUTH_PAGES = /^\/(login|accept-invite)(?:[/?#]|$)/

export function safeReturnTo(value, fallback = '/') {
  if (typeof value !== 'string') return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  if (/[\u0000-\u001f]/.test(value)) return fallback
  if (AUTH_PAGES.test(value)) return fallback
  return value
}

// The full path of a router location: pathname plus query and hash.
export const pathOf = (location) => `${location.pathname}${location.search || ''}${location.hash || ''}`
