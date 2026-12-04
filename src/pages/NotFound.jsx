// An address that matches no page: say so, instead of quietly landing on
// Overview, so a broken bookmark or a mistyped link is visible.
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { homeFor } from '../lib/roles'

export default function NotFound() {
  const { pathname } = useLocation()
  const { role } = useAuth()
  const home = homeFor(role)
  return (
    <div data-not-found className="cc-card mx-auto mt-10 max-w-md p-6 text-center">
      <h1 className="text-lead font-semibold">Page not found</h1>
      <p className="mt-2 break-words text-body text-muted">
        Nothing lives at <code className="text-ink2">{pathname}</code>. The link may be old, or the address mistyped.
      </p>
      <div className="mt-5 flex justify-center">
        <Link to={home} replace className="btn-primary flex min-h-[40px] items-center rounded-lg px-4 text-body font-semibold">
          {home === '/' ? 'Go to Overview' : 'Go to Workbench'}
        </Link>
      </div>
    </div>
  )
}
