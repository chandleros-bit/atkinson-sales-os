// Where the top-bar business switch applies, so there is only ever one
// business control on screen and it never sits on a page it can't change.
//   'all'  - the page follows All / MPG / Bayway
//   'book' - the page shows one book at a time: the switch offers MPG | Bayway
//   'none' - the page is fixed to a book or has no book (Loans, Reference,
//            Settings...): the switch is hidden; lockedBook() says whose page
//            it is, and the top bar shows a locked chip instead (spec 2026-12-10).
const ALL = [/^\/$/, /^\/today/, /^\/(priority|workbench)/, /^\/calendar/, /^\/tasks/, /^\/activity/, /^\/people\/activity/, /^\/reports/, /^\/analytics/]
const BOOK = [/^\/pipeline/, /^\/contacts/]

export function filterScope(pathname) {
  if (BOOK.some((re) => re.test(pathname))) return 'book'
  if (ALL.some((re) => re.test(pathname))) return 'all'
  return 'none'
}

// Pages that belong to one book: the top bar names it with a lock.
const LOCKED = [
  [/^\/people\/(borrowers|partners)(\/|$)/, 'bay'],
  [/^\/people\/merchants(\/|$)/, 'mpg'],
  [/^\/bayway\//, 'bay'],
  [/^\/mpg\//, 'mpg'],
]

export function lockedBook(pathname) {
  return LOCKED.find(([re]) => re.test(pathname))?.[1] || null
}
