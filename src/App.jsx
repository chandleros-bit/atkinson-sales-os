import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { BusinessProvider } from './context/BusinessContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import AcceptInvite from './pages/AcceptInvite'
import NotFound from './pages/NotFound'
import BookPage from './components/BookPage'
import SectionTabs from './components/SectionTabs'
import { canVisit, homeFor } from './lib/roles'
import { lazyPage } from './lib/lazyPage'
import { pathOf } from './lib/returnTo'
import PeopleHome from './components/PeopleHome'
import { REDIRECTS } from './lib/navRedirects'

// Every page but the sign-in screens is its own
// file, fetched the first time it's opened. Layout shows the loading line.
const Overview = lazyPage(() => import('./pages/Overview')) // the Reports Month tab
const Today = lazyPage(() => import('./pages/Today'))
const Home = lazyPage(() => import('./pages/Home'))
const Workbench = lazyPage(() => import('./pages/Workbench'))
const SyncStatus = lazyPage(() => import('./pages/SyncStatus'))
const Pipeline = lazyPage(() => import('./pages/Pipeline'))
const Contacts = lazyPage(() => import('./pages/Contacts'))
const Calendar = lazyPage(() => import('./pages/Calendar'))
const Activity = lazyPage(() => import('./pages/Activity'))
const PriorityLeads = lazyPage(() => import('./pages/PriorityLeads'))
const Reports = lazyPage(() => import('./pages/Reports'))
const Reference = lazyPage(() => import('./pages/Reference'))
const Analytics = lazyPage(() => import('./pages/Analytics'))
const Tasks = lazyPage(() => import('./pages/Tasks'))
const RateLeads = lazyPage(() => import('./pages/RateLeads'))
const Settings = lazyPage(() => import('./pages/Settings'))
const Loans = lazyPage(() => import('./pages/Loans'))
const Opportunities = lazyPage(() => import('./pages/Opportunities'))
const Partners = lazyPage(() => import('./pages/Partners'))
const Drafts = lazyPage(() => import('./pages/Drafts'))
const TuneUp = lazyPage(() => import('./pages/TuneUp'))
const PowerDialer = lazyPage(() => import('./pages/PowerDialer'))
const DialScreen = lazyPage(() => import('./pages/DialScreen'))
const PushQueue = lazyPage(() => import('./pages/PushQueue'))
const DialerSettings = lazyPage(() => import('./pages/DialerSettings'))
const PersonPage = lazyPage(() => import('./pages/PersonPage'))

const REPORT_TABS = [
  ['/reports/month', 'Month'],
  ['/reports', 'Scoreboard'],
  ['/analytics', 'Analytics'],
  ['/bayway/loans', 'Loans'],
  ['/bayway/tune-up', 'Friday tune-up'],
]
const PEOPLE_TABS = [
  ['/people/borrowers', 'Borrowers'],
  ['/people/merchants', 'Merchants'],
  ['/people/partners', 'Partners'],
  ['/people/activity', 'Activity', /^\/(people\/activity|(mpg|bayway)\/activity)(\/|$)/],
]
const SETTINGS_TABS = [
  ['/sync', 'Sync status'],
  ['/settings', 'Settings'],
]

function Protected({ children }) {
  const { isAuthed, loading, role, roleError, signOut } = useAuth()
  const location = useLocation()
  const { pathname } = location
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-ui text-muted">
        Loading…
      </div>
    )
  }
  // Remember where you were headed so sign-in can send you back there.
  if (!isAuthed) return <Navigate to="/login" replace state={{ from: pathOf(location) }} />
  // Signed in but not in user_roles (or the lookup failed): RLS shows nothing anyway.
  if (!role) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center text-ui text-muted">
        <p className="text-ui font-semibold text-[color:var(--text)]">This login has no access to the OS yet.</p>
        {roleError && <p>Couldn't check access: {roleError}</p>}
        <button type="button" onClick={signOut} className="rounded-full border border-line2 px-3 py-1.5 font-semibold">
          Sign out
        </button>
      </div>
    )
  }
  if (!canVisit(role, pathname)) return <Navigate to={homeFor(role)} replace />
  return children
}

// Home is the first page (Updog specs Release 1 #7). Today's saved lists used
// to live at /?list=<key>: old bookmarks and briefing links still land on them.
function Root() {
  const { search } = useLocation()
  if (new URLSearchParams(search).has('list')) return <Navigate to={`/today${search}`} replace />
  return <Home />
}

export default function App() {
  return (
    <AuthProvider>
      <BusinessProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/accept-invite" element={<AcceptInvite />} />
            <Route
              element={
                <Protected>
                  <Layout />
                </Protected>
              }
            >
              <Route path="/" element={<Root />} />
              <Route path="/today" element={<Today />} />
              {/* The Workbench (calls + work); /priority kept so old links work. */}
              <Route path="/priority" element={<Workbench />} />
              <Route path="/workbench" element={<Workbench />} />
              <Route path="/calendar" element={<Calendar />} />
              {/* One nav link each; the pages are tabs. */}
              <Route element={<SectionTabs label="Reports" tabs={REPORT_TABS} />}>
                <Route path="/reports/month" element={<Overview />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/bayway/loans" element={<Loans />} />
                <Route path="/bayway/tune-up" element={<TuneUp />} />
              </Route>
              {/* People: borrowers, merchants, partners and activity (spec 2026-12-10). */}
              <Route path="/people" element={<PeopleHome />} />
              <Route path="/contacts" element={<PeopleHome />} />
              <Route element={<SectionTabs label="People" tabs={PEOPLE_TABS} />}>
                <Route path="/people/borrowers" element={<Contacts key="bay" biz="bay" />} />
                <Route path="/people/merchants" element={<Contacts key="mpg" biz="mpg" />} />
                <Route path="/people/partners" element={<Partners />} />
                <Route path="/people/activity" element={<Activity />} />
                {/* Old per-book activity links keep their book. */}
                <Route path="/mpg/activity" element={<Activity biz="mpg" />} />
                <Route path="/bayway/activity" element={<Activity biz="bay" />} />
              </Route>
              {/* One person's record page. React Router ranks the static People
                  tabs above this dynamic segment, so they keep their pages. */}
              <Route path="/people/:id" element={<PersonPage />} />
              {REDIRECTS.map(([from, to]) => (
                <Route key={from} path={from} element={<Navigate replace to={to} />} />
              ))}
              <Route path="/tasks" element={<Tasks />} />
              <Route path="/dialer" element={<PowerDialer />} />
              <Route path="/dialer/queue" element={<PushQueue />} />
              <Route path="/dialer/settings" element={<DialerSettings />} />
              <Route path="/dialer/:listId" element={<DialScreen />} />
              <Route path="/reference" element={<Reference />} />
              <Route path="/rate" element={<RateLeads />} />
              <Route path="/pipeline" element={<BookPage page={Pipeline} />} />
              {/* Per-book routes: old links and bookmarks keep working. */}
              <Route path="/mpg/pipeline" element={<Pipeline biz="mpg" />} />
              <Route path="/bayway/pipeline" element={<Pipeline biz="bay" />} />
              <Route path="/bayway/opportunities" element={<Opportunities />} />
              <Route path="/bayway/drafts" element={<Drafts />} />
              <Route path="/bayway/priority-leads" element={<PriorityLeads />} />
              <Route element={<SectionTabs label="Settings" tabs={SETTINGS_TABS} />}>
                <Route path="/sync" element={<SyncStatus />} />
                <Route path="/settings" element={<Settings />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </BusinessProvider>
    </AuthProvider>
  )
}
