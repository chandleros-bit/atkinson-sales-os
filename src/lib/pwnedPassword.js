// Has this password shown up in a known data breach? Supabase only checks on
// its Pro plan, so the password screen (AcceptInvite) asks Have I Been Pwned
// itself before saving.
//
// k-anonymity: only the first 5 hex characters of the password's SHA-1 leave
// the browser. The service answers with every breached hash that starts with
// them (padded with decoys, Add-Padding), and the match happens here.
//
// Fails open: if the service is down, slow or blocked, the answer is null and
// the password is saved as normal. Being unable to set a password because a
// third party is down would be worse than skipping the check.

const RANGE_URL = 'https://api.pwnedpasswords.com/range/'

async function sha1Hex(text) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
}

// How many times the password appears in breaches: 0 for none, null when
// the check couldn't run.
export async function timesPwned(password, { fetchImpl = globalThis.fetch, timeoutMs = 4000 } = {}) {
  if (!password || !fetchImpl || !globalThis.crypto?.subtle) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const hash = await sha1Hex(password)
    const prefix = hash.slice(0, 5)
    const suffix = hash.slice(5)
    const res = await fetchImpl(RANGE_URL + prefix, { headers: { 'Add-Padding': 'true' }, signal: controller.signal })
    if (!res.ok) return null
    const body = await res.text()
    for (const line of body.split('\n')) {
      const [s, count] = line.trim().split(':')
      if (s === suffix) return Number(count) || 0 // padding decoys carry 0
    }
    return 0
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function pwnedMessage(times) {
  if (!times) return null
  const n = times.toLocaleString('en-US')
  return `This password has appeared in ${n} known data breach${times === 1 ? '' : 'es'}, so it is easy to guess. Choose a different one.`
}
