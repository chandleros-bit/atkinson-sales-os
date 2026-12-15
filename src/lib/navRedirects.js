// Routes that moved in the navigation slim-down (spec 2026-12-10). App.jsx
// turns each pair into <Navigate replace>, so bookmarks, Slack alerts and
// briefing-email links keep working. /contacts and /people pick the tab by
// book (components/PeopleHome.jsx).
import { isRecordPath } from './openPerson'

export const REDIRECTS = [
  ['/mpg/contacts', '/people/merchants'],
  ['/bayway/contacts', '/people/borrowers'],
  ['/bayway/partners', '/people/partners'],
  ['/activity', '/people/activity'],
]

// The People link in the sidebar and the phone tab. /people redirects by the
// business filter's book, so from a page already inside People the link
// points at the current page instead of switching tabs on you.
// One person's record page (/people/<id>) isn't a People tab: the link goes
// to /people from there, or it would point at the page you're on.
export const peopleHref = (pathname) =>
  !isRecordPath(pathname) && /^\/(people\/|(mpg|bayway)\/activity)/.test(pathname) ? pathname : '/people'
