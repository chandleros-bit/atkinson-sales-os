// Pages that share one nav link get a tab bar above them: Reports
// (Scoreboard, Analytics, Loans, Friday tune-up), People (Borrowers,
// Merchants, Partners, Activity) and Settings (Sync status, Settings). Each
// tab keeps its own route, so old links still land on the right tab. A tab
// can carry a third item, a pattern for other routes that should light it.
import { Link, Outlet, useLocation } from 'react-router-dom'

export default function SectionTabs({ label, tabs }) {
  const { pathname } = useLocation()
  return (
    <>
      <nav aria-label={label} className="-mt-3 mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([to, text, match]) => {
          const on = pathname === to || (match ? match.test(pathname) : false)
          return (
            <Link
              key={to}
              to={to}
              aria-current={on ? 'page' : undefined}
              className={`-mb-px flex min-h-[38px] flex-none items-center border-b-2 px-3 text-body ${
                on
                  ? 'border-[color:var(--chrome)] font-semibold text-[color:var(--text)]'
                  : 'border-transparent text-muted hover:text-[color:var(--text)]'
              }`}
            >
              {text}
            </Link>
          )
        })}
      </nav>
      <Outlet />
    </>
  )
}
