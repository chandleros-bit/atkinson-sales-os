import { Suspense, useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Toaster from './Toaster'
import ReminderHost from './ReminderHost'
import PostCallHost from './PostCallHost'
import CallBlockHost from './CallBlockHost'
import SearchPalette, { openSearch } from './SearchPalette'
import { RecordHost } from './RecordHost'
import LogVisitHost from './LogVisitHost'
import LogActivityHost from './LogActivityHost'
import ScheduleHost from './ScheduleHost'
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
import { peopleHref } from '../lib/navRedirects'
import { isRecordPath } from '../lib/openPerson'
import LockedBook from './LockedBook'
import { filterScope, lockedBook } from '../lib/filterScope'
import { PageSkeleton } from './ui/Skeleton'

// Under 640px (phones) the sidebar becomes a slide-in menu behind a top bar,
// and the pages used most get a bottom tab bar, so pages get the full width.
const TITLES = [
  [/^\/$/, 'Home'],
  [/^\/today/, 'Today'],
  [/^\/(priority|workbench)/, 'Workbench'],
  [/^\/calendar/, 'Calendar'],
  [/^\/reports/, 'Reports'],
  [/^\/analytics/, 'Analytics'],
  [/^\/tasks/, 'Tasks'],
  [/^\/people\/borrowers/, 'Borrowers'],
  [/^\/people\/merchants/, 'Merchants'],
  [/^\/people\/partners/, 'Partners'],
  [/^\/people\/activity/, 'Activity'],
  [/^\/people$/, 'People'],
  // One person's record page (after the People tabs above, which win).
  [/^\/people\/[^/]+$/, 'Person'],
  [/^\/activity/, 'Activity'],
  [/^\/pipeline/, 'Pipeline'],
  [/^\/contacts/, 'Contacts'],
  [/^\/mpg\/pipeline/, 'Pipeline'],
  [/^\/mpg\/activity/, 'Activity'],
  [/^\/mpg\/contacts/, 'Contacts'],
  [/^\/bayway\/pipeline/, 'Pipeline'],
  [/^\/bayway\/priority-leads/, 'Priority Leads'],
  [/^\/bayway\/loans/, 'Loans'],
  [/^\/bayway\/opportunities/, 'Past clients'],
  [/^\/bayway\/partners/, 'Partners'],
  [/^\/bayway\/drafts/, 'Drafts'],
  [/^\/bayway\/tune-up/, 'Friday tune-up'],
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
  const locked = lockedBook(pathname)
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
      {role !== 'assistant' && locked && <LockedBook book={locked} />}
      {role !== 'assistant' && !locked && scope !== 'none' && (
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
  const locked = lockedBook(pathname)
  return (
    <div className="sticky top-0 z-nav -mx-10 mb-6 hidden h-[56px] items-center justify-end gap-3 border-b border-line bg-panel/95 px-10 backdrop-blur sm:flex">
      {isDemoMode && <DemoPill className="mr-auto" />}
      {role !== 'assistant' && locked && <LockedBook book={locked} />}
      {role !== 'assistant' && !locked && scope !== 'none' && (
        <div className={scope === 'book' ? 'w-[184px]' : 'w-[248px]'}>
          <BusinessFilter books={scope === 'book'} />
        </div>
      )}
      <NewMenu />
    </div>
  )
}

// Phone tab bar (spec 2026-12-10): Home, Today, Pipeline, People, Calendar, More
// (Home added first by Updog specs Release 1 #7).
// More opens the same menu as the top-left button. The assistant gets her
// Workbench in place of the pages she can't open.
const TAB_LINKS = [
  { to: '/', label: 'Home', icon: 'home', on: (p) => p === '/' },
  { to: '/today', label: 'Today', icon: 'check', on: (p) => p.startsWith('/today') },
  { to: '/pipeline', label: 'Pipeline', icon: 'pipeline', on: (p) => /^\/((mpg|bayway)\/)?pipeline/.test(p) },
  { to: '/people', label: 'People', icon: 'users', on: (p) => /^\/(people|contacts|(mpg|bayway)\/(contacts|activity|partners)|activity)/.test(p) },
  { to: '/calendar', label: 'Calendar', icon: 'calendar', on: (p) => p.startsWith('/calendar') },
]
const ASSISTANT_TAB = { to: '/workbench', label: 'Workbench', icon: 'bench', on: (p) => /^\/(priority|workbench)/.test(p) }

function BottomNav({ onMore, menuOpen }) {
  const { pathname } = useLocation()
  const { role } = useAuth()
  const links = [...(role === 'assistant' ? [ASSISTANT_TAB] : []), ...TAB_LINKS.filter((it) => canVisit(role, it.to))]
  const cls = (on) =>
    `flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-micro font-semibold ${on ? 'text-[color:var(--chrome)]' : 'text-muted'}`
  return (
    <nav
      aria-label="Tabs"
      style={{ gridTemplateColumns: `repeat(${links.length + 1}, minmax(0, 1fr))` }}
      className="fixed inset-x-0 bottom-0 z-nav grid border-t border-line bg-panel/95 pb-[env(safe-area-inset-bottom)] shadow-float backdrop-blur sm:hidden"
    >
      {links.map((it) => {
        const on = it.on(pathname)
        return (
          <Link key={it.label} to={it.label === 'People' ? peopleHref(pathname) : it.to} aria-current={on ? 'page' : undefined} className={cls(on)}>
            <span aria-hidden="true" className={`mb-0.5 h-[3px] w-5 rounded-full ${on ? 'bg-[color:var(--chrome)]' : 'bg-transparent'}`} />
            <Icon name={it.icon} size={20} strokeWidth={1.9} />
            {it.label}
          </Link>
        )
      })}
      <button type="button" onClick={onMore} aria-haspopup="dialog" aria-expanded={menuOpen} className={cls(false)}>
        <span aria-hidden="true" className="mb-0.5 h-[3px] w-5" />
        <Icon name="menu" size={20} strokeWidth={1.9} />
        More
      </button>
    </nav>
  )
}

export default function Layout() {
  const { isDemoMode } = useAuth()
  const { pathname } = useLocation()
  // /people/:id has its own thumb bar on a phone: no tab bar under it, and
  // toasts sit above it.
  const record = isRecordPath(pathname)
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
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      {!record && <BottomNav onMore={() => setMenuOpen(true)} menuOpen={menuOpen} />}
      <Toaster raised={record} />
      <ConfirmHost />
      <SearchPalette />
      <RecordHost />
      <LogVisitHost />
      <LogActivityHost />
      <ScheduleHost />
      <ReminderHost />
      <PostCallHost />
      <CallBlockHost />
    </div>
  )
}
