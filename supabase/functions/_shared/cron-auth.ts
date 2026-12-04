// Who may run a cron-driven function.
//
// The sync functions and daily-briefing are deployed --no-verify-jwt so
// pg_cron can call them. Turning JWT verification on would not help: the
// public anon key is itself a valid JWT, ships in the browser bundle and is
// committed in the old cron migrations. So the check lives here:
//
//   pg_cron  header x-cron-secret equal to the CRON_SECRET function secret.
//            The cron jobs read the same value from Vault (migration 0080).
//   owner    only where the function passes allowOwner (fub-sync's "Run sync
//            now" button): a signed-in user whose user_roles role is 'owner'.
//
// Rotating (README runbook): CRON_SECRET_PREVIOUS also passes while it is set,
// so the jobs keep working between the function-secret change and the Vault
// change. Unset it when the rotation is done.
//
// Fails closed: with CRON_SECRET unset, only the owner path can pass.
// Returns null to go ahead, or the Response to send back.

const deny = (status: number) =>
  new Response(JSON.stringify({ ok: false, error: status === 403 ? 'forbidden' : 'unauthorized' }), {
    status,
    headers: { 'content-type': 'application/json' },
  })

// Constant-time string compare, so the secret can't be guessed byte by byte
// from response timing. Empty or missing never matches.
export function safeEqual(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ (y[i % (y.length || 1)] ?? 0)
  return diff === 0
}

type Opts = {
  env?: (k: string) => string | undefined
  db?: any // service client; needed only with allowOwner
  allowOwner?: boolean
}

export async function denyUnlessCron(req: Request, { env = (k) => Deno.env.get(k), db = null, allowOwner = false }: Opts = {}) {
  const sent = req.headers.get('x-cron-secret')
  if (safeEqual(sent, env('CRON_SECRET')) || safeEqual(sent, env('CRON_SECRET_PREVIOUS'))) return null
  if (!allowOwner || !db) return deny(401)

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return deny(401)
  const { data, error } = await db.auth.getUser(token)
  const userId = data?.user?.id
  if (error || !userId) return deny(401)
  const { data: roleRow } = await db.from('user_roles').select('role').eq('user_id', userId).maybeSingle()
  return roleRow?.role === 'owner' ? null : deny(403)
}
