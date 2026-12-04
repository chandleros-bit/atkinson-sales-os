import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Toaster from './Toaster'
import ReminderHost from './ReminderHost'
import PostCallHost from './PostCallHost'
import SearchPalette, { openSearch } from './SearchPalette'
import { PersonSheetHost } from './PersonSheet'
import LogVisitHost from './LogVisitHost'
import BusinessFilter from './BusinessFilter'
import NewMenu from './NewMenu'
import Icon from './Icon'
import ErrorBoundary from './ErrorBoundary'
import Modal from './ui/Modal'
import { ConfirmHost } from './ui/ConfirmDialog'
import { useAuth } from '../context/AuthContext'
import { usePriorityQueue } from '../lib/usePriorityQueue'
import { useNow } from '../lib/useNow'
import { lateLeadCount, titleFor } from '../lib/cardHealth'
import { canVisit } from '../lib/roles'
import { filterScope } from '../lib/filterScope'

// Under 640px (phones) the sidebar becomes a slide-in menu behind a top bar,
// and the pages used most get a bottom tab bar, so pages get the full width.
const TITLES = [
  [/^\/$/, 'Overview'],
  [/^\/(priority|workbench)/, 'Workbench'],
  [/^\/calendar/, 'Calendar'],
  [/^\/reports/, 'Reports'],
  [/^\/analytics/, 'Analytics'],
  [/^\/tasks/, 'Tasks'],
  [/^\/activity/, 'Activity'],
  [/^\/pipeline/, 'Pipeline'],
  [/^\/contacts/, 'Contacts'],
  [/^\/mpg\/pipeline/, 'Pipeline'],
  [/^\/mpg\/activity/, 'Activity'],
  [/^\/mpg\/contacts/, 'Contacts'],
  [/^\/bayway\/pipeline/, 'Pipeline'],
  [/^\/bayway\/priority-leads/, 'Priority Leads'],
  [/^\/bayway\/loans/, 'Loans'],
  [/^\/bayway\/opportunities/, 'Opportunities'],
  [/^\/bayway\/partners/, 'Partners'],
  [/^\/bayway\/drafts/, 'Drafts'],
  [/^\/bayway\/tune-up/, 'Tune-up'],
  [/^\/dialer\/queue/, 'Ready to Push'],
  [/^\/dialer\/settings/, 'Dialer settings'],
  [/^\/dialer/, 'Power Dialer'],
  [/^\/reference/, 'Reference'],
  [/^\/rate/, 'Rate leads'],
  [/^\/bayway\/activity/, 'Activity'],
  [/^\/bayway\/contacts/, 'Contacts'],
  [/^\/sync/, 'Sync Status'],
  [/^\/settings/, 'Settings'],
]
export const pageTitle = (path) => TITLES.find(([re]) => re.test(path))?.[1] || 'Atkinson Sales OS'

function MobileBar({ menuOpen, onMenu }) {
  const { pathname } = useLocation()
  const { role } = useAuth()
  const scope = filterScope(pathname)
  return (
    <div className="sticky top-0 z-nav -mx-4 mb-4 flex items-center gap-2 border-b border-line bg-panel/95 px-4 py-2 backdrop-blur sm:hidden">
      <button
        type="button"
        onClick={onMenu}
        aria-label="Open menu"
        aria-expanded={menuOpen}
        className="grid h-10 w-10 flex-none place-items-center rounded-lg border border-line2 text-muted"
      >
        <Icon name="menu" size={19} />
      </button>
      <div className="min-w-0 flex-1 truncate text-ui font-semibold" data-page-title>
        {pageTitle(pathname)}
      </div>
      {role !== 'assistant' && scope !== 'none' && (
        <div className={`flex-none ${scope === 'book' ? 'w-[132px] max-[379px]:w-[84px]' : 'w-[164px] max-[379px]:w-[124px]'}`}>
          <BusinessFilter compact books={scope === 'book'} />
        </div>
      )}
      <button
        type="button"
        onClick={openSearch}
        aria-label="Search"
        className="grid h-10 w-10 flex-none place-items-center rounded-lg border border-line2 text-muted"
      >
        <Icon name="search" size={19} />
      </button>
    </div>
  )
}

// Sample data, not the live books: a small pill instead of a full-width banner.
function DemoPill({ className = '' }) {
  return (
    <span
      title="Every page shows sample data. Add your Supabase URL and anon key to .env and restart to sign in."
      className={`inline-flex flex-none items-center rounded-full border border-warn-line bg-warn-bg px-2.5 py-0.5 text-caption font-semibold text-warn-ink ${className}`}
    >
      Demo data
    </span>
  )
}

// Desktop top bar: the business switch and + New, pinned while the page
// scrolls. The page names itself in its own header (PageHeader's h1), so the
// bar doesn't repeat it. The switch shows only where it changes the page
// (lib/filterScope).
function TopBar() {
  const { pathname } = useLocation()
  const { role, isDemoMode } = useAuth()
  const scope = filterScope(pathname)
  return (
    <div className="sticky top-0 z-nav -mx-10 mb-6 hidden h-[56px] items-center justify-end gap-3 border-b border-line bg-panel/95 px-10 backdrop-blur sm:flex">
      {isDemoMode && <DemoPill className="mr-auto" />}
      {role !== 'assistant' && scope !== 'none' && (
        <div className={scope === 'book' ? 'w-[184px]' : 'w-[248px]'}>
          <BusinessFilter books={scope === 'book'} />
        </div>
      )}
      <NewMenu />
    </div>
  )
}

// Phone tab bar: the five pages used on the go. Pipeline follows the book
// filter (/pipeline picks the book).
function BottomNav() {
  const { pathname } = useLocation()
  const { role } = useAuth()
  const items = [
    { to: '/', label: 'Home', icon: 'home', on: pathname === '/' },
    { to: '/workbench', label: 'Workbench', icon: 'bench', on: /^\/(priority|workbench)/.test(pathname) },
    { to: '/pipeline', label: 'Pipeline', icon: 'pipeline', on: /\/pipeline$/.test(pathname) },
    { to: '/tasks', label: 'Tasks', icon: 'tasks', on: pathname.startsWith('/tasks') },
    { to: '/calendar', label: 'Calendar', icon: 'calendar', on: pathname.startsWith('/calendar') },
  ]
  const shown = items.filter((it) => canVisit(role, it.to))
  return (
    <nav
      aria-label="Main"
      style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}
      className="fixed inset-x-0 bottom-0 z-nav grid border-t border-line bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      {shown.map((it) => (
        <NavLink
          key={it.label}
          to={it.to}
          aria-current={it.on ? 'page' : undefined}
          className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-micro font-semibold ${it.on ? 'text-[color:var(--text)]' : 'text-muted'}`}
        >
          <Icon name={it.icon} size={20} strokeWidth={1.9} />
          {it.label}
        </NavLink>
      ))}
    </nav>
  )
}

export default function Layout() {
  const { isDemoMode } = useAuth()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  // A page change (a link, Back) closes the phone menu.
  useEffect(() => setMenuOpen(false), [pathname])
  // "(1) New lead waiting · Atkinson Sales OS" while a new lead's timer is red.
  // queue rows are v_lead_signals rows: they carry stage, crm_created_at and
  // last_outbound_call_at for both books.
  const { queue, rules } = usePriorityQueue('all')
  const now = useNow(30_000)
  const late = lateLeadCount(queue, rules, now)
  useEffect(() => {
    document.title = titleFor(late)
  }, [late])

  return (
    <div className="flex min-h-screen">
      {/* Pinned to the window: a long menu scrolls inside it, never stretching the page. */}
      <div className="sticky top-0 hidden h-screen sm:flex">
        <Sidebar />
      </div>
      {menuOpen && (
        <Modal variant="drawer" label="Menu" onClose={() => setMenuOpen(false)} containerClassName="items-stretch justify-start sm:hidden">
          <Sidebar onNavigate={() => setMenuOpen(false)} />
        </Modal>
      )}
      <main className="min-w-0 flex-1 px-4 pb-[calc(84px+env(safe-area-inset-bottom))] sm:px-10 sm:pb-12">
        <MobileBar menuOpen={menuOpen} onMenu={() => setMenuOpen(true)} />
        <TopBar />
        {isDemoMode && <DemoPill className="mb-3 sm:hidden" />}
        {/* A page that crashes shows a card; the shell around it keeps working. */}
        <ErrorBoundary resetKey={pathname}>
          {/* Pages load on demand (lib/lazyPage): the shell stays while one does. */}
          <Suspense fallback={<div className="py-16 text-center text-body text-muted">Loading…</div>}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <BottomNav />
      <Toaster />
      <ConfirmHost />
      <SearchPalette />
      <PersonSheetHost />
      <LogVisitHost />
      <ReminderHost />
      <PostCallHost />
    </div>
  )
}
