import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase, isDemoMode } from '../lib/supabase'
import { LogoMark } from '../components/Icon'
import { safeReturnTo } from '../lib/returnTo'

export default function Login() {
  const { signIn, isAuthed, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // The page Protected sent you here from; Overview if none.
  const dest = safeReturnTo(location.state?.from)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  // 'signin' or 'reset' (Forgot password: emails a link to /accept-invite).
  const [mode, setMode] = useState('signin')
  const [sent, setSent] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError(null)
    const err = await signIn(email, password)
    if (err) {
      setError(err.message)
      setBusy(false)
    } else {
      navigate(dest, { replace: true })
    }
  }

  const sendReset = async () => {
    if (isDemoMode) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/accept-invite`,
    })
    setBusy(false)
    if (err) setError(err.message)
    else setSent(true)
  }

  const switchMode = (next) => {
    setMode(next)
    setError(null)
    setSent(false)
  }

  const reset = mode === 'reset'

  const onSubmit = (e) => {
    e.preventDefault()
    if (busy) return
    if (reset) {
      if (email) sendReset()
    } else if (email && password) {
      submit()
    }
  }

  // Already signed in (a bookmark to /login, or the sign-in just landed).
  if (isAuthed && !loading) return <Navigate to={dest} replace />

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={onSubmit} noValidate className="cc-card w-full max-w-sm p-7">
        <div className="mb-6 flex items-center gap-3">
          <LogoMark size={40} />
          <div>
            <div className="text-ui font-semibold">Atkinson Sales OS</div>
            <div className="text-caption text-muted">{reset ? 'Reset your password' : 'Sign in to your dashboard'}</div>
          </div>
        </div>

        <label className="mb-1 block text-caption font-medium text-muted" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mb-4 w-full rounded-lg border border-line2 bg-panel2 px-3 py-2.5 text-ui outline-none focus:border-line2"
          autoComplete="email"
        />

        {!reset && (
          <>
            <label className="mb-1 block text-caption font-medium text-muted" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mb-5 w-full rounded-lg border border-line2 bg-panel2 px-3 py-2.5 text-ui outline-none"
              autoComplete="current-password"
            />
          </>
        )}

        {error && (
          <div role="alert" className="mb-4 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-caption text-neg-ink">
            {error}
          </div>
        )}

        {reset && sent && (
          <div role="status" className="mb-4 rounded-lg border border-line2 bg-panel2 px-3 py-2 text-caption text-muted">
            If that email has a login, a reset link is on its way.
          </div>
        )}

        {reset ? (
          <button
            type="submit"
            disabled={busy || !email}
            className="btn-primary w-full rounded-lg py-3 text-ui font-semibold disabled:opacity-50"
          >
            {busy ? 'Sending…' : 'Send reset link'}
          </button>
        ) : (
          <button
            type="submit"
            disabled={busy || !email || !password}
            className="btn-primary w-full rounded-lg py-3 text-ui font-semibold disabled:opacity-50"
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        )}

        {!isDemoMode && (
          <button
            type="button"
            onClick={() => switchMode(reset ? 'signin' : 'reset')}
            className="mt-3 w-full text-center text-caption text-muted hover:text-[color:var(--text)]"
          >
            {reset ? 'Back to sign in' : 'Forgot password?'}
          </button>
        )}
      </form>
    </div>
  )
}
