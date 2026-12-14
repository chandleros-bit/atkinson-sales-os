// Routes that moved in the navigation slim-down (spec 2026-12-10). App.jsx
// turns each pair into <Navigate replace>, so bookmarks, Slack alerts and
// briefing-email links keep working. /contacts and /people pick the tab by
// book (components/PeopleHome.jsx).
export const REDIRECTS = [
  ['/mpg/contacts', '/people/merchants'],
  ['/bayway/contacts', '/people/borrowers'],
  ['/bayway/partners', '/people/partners'],
  ['/activity', '/people/activity'],
]
