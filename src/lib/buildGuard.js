// Without VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY the app runs in demo mode:
// no sign-in, owner access, sample data. Fine on a laptop or a preview; never
// on the live site. vite.config.js calls this and fails a Vercel production
// build that would ship it. Returns null when the build may go ahead.
export function demoBuildProblem(env = {}, processEnv = {}) {
  if (processEnv.VERCEL_ENV !== 'production') return null
  const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'].filter((k) => !String(env[k] || '').trim())
  if (!missing.length) return null
  return `Refusing to build production without ${missing.join(' and ')}: the site would run in demo mode with no sign-in. Set them in Vercel (Production) and redeploy.`
}
