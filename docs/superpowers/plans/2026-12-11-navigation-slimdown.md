# Navigation slim-down Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Five main links (Today, Pipeline, People, Calendar, Reports), a Saved lists group, a More group, a People section with tabs, Loans and Friday tune-up as Reports tabs, a locked business chip on one-book pages, and matching phone tabs. Every old route keeps working.

**Architecture:** Routing and chrome only. `App.jsx` gains a People `SectionTabs` group and redirects (listed in a new `src/lib/navRedirects.js` so they can be tested). `filterScope.js` gains `lockedBook(pathname)`; a new `LockedBook` chip replaces the business switch where `lockedBook` returns a book. `Sidebar.jsx` is rewritten around three lists (main, saved, more). `Layout.jsx` titles and phone tabs follow.

**Spec:** `docs/superpowers/specs/2026-12-10-navigation-slimdown-design.md` (visual notes included). Style: `docs/superpowers/specs/2026-12-11-relate-restyle-design.md`.

**Sequencing decisions (this plan ships before the Today queue):**
- **Today** points at `/`, which is still the Overview page until the Today plan replaces it. Its title becomes "Today" now.
- **Saved lists** are static links for now: **Workbench** (keeps the urgent badge), **Drafts**, **Past clients** (`/bayway/opportunities`). Calls / Files / Partners / theme / Going quiet as queue filters, the Today count badge, and pinning arrive with the Today plan, when lists become filters over the queue (YAGNI until then).
- **More** is a native `<details>` disclosure, open when one of its pages is the current page. Links stay in the DOM when closed, which keeps tests simple and keyboard access free.
- `/mpg/activity` and `/bayway/activity` keep rendering their forced book, but inside the People tabs (Activity tab lit), instead of redirecting, so the book choice isn't lost.

**Tech Stack:** React 18, React Router 6, Vite, Tailwind (locked scale, see `src/designSystem.test.js`), Vitest + jsdom render tests.

---

## Files

- **Modify** `src/lib/filterScope.js` (+ `filterScope.test.js`): `/people/activity` follows All; new `lockedBook()`.
- **Create** `src/components/LockedBook.jsx` + `LockedBook.render.test.jsx`.
- **Modify** `src/components/Icon.jsx`: add the `lock` icon.
- **Modify** `src/components/SectionTabs.jsx` (+ new `SectionTabs.render.test.jsx`): optional per-tab match pattern.
- **Create** `src/lib/navRedirects.js` + `navRedirects.test.js`.
- **Create** `src/components/PeopleHome.jsx` + `PeopleHome.render.test.jsx`.
- **Modify** `src/App.jsx`: People routes and tabs, redirects, Reports tabs.
- **Modify** `src/components/Layout.jsx` (+ `Layout.titles.test.js`, new `Layout.nav.render.test.jsx`): titles, TopBar / MobileBar chip, phone tabs with More.
- **Modify** `src/components/Sidebar.jsx` (+ `Sidebar.render.test.jsx`).
- **Modify** `src/lib/roles.test.js`.

Commands:
- one file: `npx vitest run <path>`
- suite: `npx vitest run` (expect 192+ files green)
- build: `npx vite build`

---

### Task 1: `lockedBook()` and People in filterScope

**Files:** Modify `src/lib/filterScope.js`, `src/lib/filterScope.test.js`

- [ ] **Step 1: Write the failing tests** (append to `src/lib/filterScope.test.js`)

```js
import { lockedBook } from './filterScope'

describe('filterScope for People', () => {
  it('lets People > Activity follow All / MPG / Bayway', () => {
    expect(filterScope('/people/activity')).toBe('all')
  })
  it('hides the switch on the one-book People tabs', () => {
    for (const p of ['/people/borrowers', '/people/merchants', '/people/partners']) expect(filterScope(p)).toBe('none')
  })
})

describe('lockedBook', () => {
  it.each([
    ['/people/borrowers', 'bay'],
    ['/people/partners', 'bay'],
    ['/people/merchants', 'mpg'],
    ['/bayway/loans', 'bay'],
    ['/bayway/tune-up', 'bay'],
    ['/bayway/drafts', 'bay'],
    ['/bayway/opportunities', 'bay'],
    ['/bayway/activity', 'bay'],
    ['/mpg/activity', 'mpg'],
    ['/mpg/pipeline', 'mpg'],
  ])('%s is locked to %s', (path, book) => {
    expect(lockedBook(path)).toBe(book)
  })
  it.each(['/', '/pipeline', '/people/activity', '/calendar', '/reports', '/settings', '/reference'])('%s is not locked', (path) => {
    expect(lockedBook(path)).toBeNull()
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/filterScope.test.js`
Expected: FAIL, `lockedBook is not a function` and `/people/activity` returns `'none'`.

- [ ] **Step 3: Implement** (replace the body of `src/lib/filterScope.js`)

```js
// Where the top-bar business switch applies, so there is only ever one
// business control on screen and it never sits on a page it can't change.
//   'all'  - the page follows All / MPG / Bayway
//   'book' - the page shows one book at a time: the switch offers MPG | Bayway
//   'none' - the page is fixed to a book or has no book (Loans, Reference,
//            Settings...): the switch is hidden; lockedBook() says whose page
//            it is, and the top bar shows a locked chip instead (spec 2026-12-10).
const ALL = [/^\/$/, /^\/(priority|workbench)/, /^\/calendar/, /^\/tasks/, /^\/activity/, /^\/people\/activity/, /^\/reports/, /^\/analytics/]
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
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/filterScope.test.js`
Expected: PASS (old and new cases).

- [ ] **Step 5: Commit**

```bash
git add src/lib/filterScope.js src/lib/filterScope.test.js
git commit -m "feat(nav): lockedBook() and People activity follows the switch"
```

---

### Task 2: The lock icon and the LockedBook chip

**Files:** Modify `src/components/Icon.jsx`; Create `src/components/LockedBook.jsx`, `src/components/LockedBook.render.test.jsx`

- [ ] **Step 1: Write the failing test** (`src/components/LockedBook.render.test.jsx`)

```jsx
// @vitest-environment jsdom
// The chip that stands in for the business switch on one-book pages.
import { describe, it, expect, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { default: LockedBook } = await import('./LockedBook')

let host
async function render(ui) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(ui))
}
beforeEach(() => (document.body.innerHTML = ''))

describe('LockedBook', () => {
  it('names Bayway in Bayway ink with a lock and a tooltip', async () => {
    await render(<LockedBook book="bay" />)
    const chip = host.querySelector('[data-locked-book="bay"]')
    expect(chip.textContent).toContain('Bayway')
    expect(chip.getAttribute('title')).toBe('This page is Bayway only.')
    expect(chip.getAttribute('style')).toContain('var(--bay-ink)')
    expect(chip.querySelector('svg')).not.toBeNull()
  })
  it('names MPG in MPG ink', async () => {
    await render(<LockedBook book="mpg" />)
    const chip = host.querySelector('[data-locked-book="mpg"]')
    expect(chip.textContent).toContain('MPG')
    expect(chip.getAttribute('style')).toContain('var(--mpg-ink)')
  })
  it('renders nothing without a book', async () => {
    await render(<LockedBook book={null} />)
    expect(host.innerHTML).toBe('')
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/components/LockedBook.render.test.jsx`
Expected: FAIL, cannot resolve `./LockedBook`.

- [ ] **Step 3: Add the lock icon** (in `src/components/Icon.jsx`, inside `ICONS`, after `key:`)

```js
  lock: 'M6 11h12v10H6z M8 11V8a4 4 0 0 1 8 0v3',
```

- [ ] **Step 4: Implement** (`src/components/LockedBook.jsx`)

```jsx
// On a page that belongs to one book (People > Borrowers, Reports > Loans...)
// the business switch would do nothing, so the top bar shows whose page it is
// instead: a pill with a lock, in the book's ink (spec 2026-12-10 navigation).
import Icon from './Icon'

const BOOKS = {
  bay: { label: 'Bayway', ink: 'var(--bay-ink)' },
  mpg: { label: 'MPG', ink: 'var(--mpg-ink)' },
}

export default function LockedBook({ book }) {
  const b = BOOKS[book]
  if (!b) return null
  return (
    <span
      data-locked-book={book}
      title={`This page is ${b.label} only.`}
      className="inline-flex min-h-[34px] flex-none items-center gap-1.5 rounded-full border border-line2 bg-panel px-3 text-ui font-semibold"
      style={{ color: b.ink }}
    >
      <Icon name="lock" size={14} strokeWidth={2} />
      {b.label}
    </span>
  )
}
```

- [ ] **Step 5: Run and see it pass**

Run: `npx vitest run src/components/LockedBook.render.test.jsx src/designSystem.test.js`
Expected: PASS (no hex in the component, only scale sizes and allowed radii).

- [ ] **Step 6: Commit**

```bash
git add src/components/Icon.jsx src/components/LockedBook.jsx src/components/LockedBook.render.test.jsx
git commit -m "feat(nav): LockedBook chip and lock icon"
```

---

### Task 3: SectionTabs with an optional match pattern

A tab can light up on routes other than its own (People > Activity on `/bayway/activity`).

**Files:** Modify `src/components/SectionTabs.jsx`; Create `src/components/SectionTabs.render.test.jsx`

- [ ] **Step 1: Write the failing test**

```jsx
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { default: SectionTabs } = await import('./SectionTabs')

const TABS = [
  ['/people/borrowers', 'Borrowers'],
  ['/people/activity', 'Activity', /^\/(people\/activity|(mpg|bayway)\/activity)/],
]
let host
async function render(path) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () =>
    createRoot(host).render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<SectionTabs label="People" tabs={TABS} />}>
            <Route path="*" element={<div>page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    ),
  )
}
const lit = () => [...host.querySelectorAll('nav[aria-label="People"] a[aria-current="page"]')].map((a) => a.textContent)
beforeEach(() => (document.body.innerHTML = ''))

describe('SectionTabs', () => {
  it('lights the tab for its own route', async () => {
    await render('/people/borrowers')
    expect(lit()).toEqual(['Borrowers'])
  })
  it('lights a tab whose pattern matches another route', async () => {
    await render('/bayway/activity')
    expect(lit()).toEqual(['Activity'])
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/components/SectionTabs.render.test.jsx`
Expected: the second case FAILS (no tab lit on `/bayway/activity`).

- [ ] **Step 3: Implement** (replace `src/components/SectionTabs.jsx`)

```jsx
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
```

Note: a plain `Link` with a computed `aria-current` is used instead of `NavLink`, because `NavLink` only sets `aria-current` when its own route matches, so a tab lit by its pattern would show the style without the attribute.

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/components/SectionTabs.render.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/SectionTabs.jsx src/components/SectionTabs.render.test.jsx
git commit -m "feat(nav): SectionTabs match pattern, royal underline"
```

---

### Task 4: Redirect table and PeopleHome

**Files:** Create `src/lib/navRedirects.js`, `src/lib/navRedirects.test.js`, `src/components/PeopleHome.jsx`, `src/components/PeopleHome.render.test.jsx`

- [ ] **Step 1: Write the failing tests**

`src/lib/navRedirects.test.js`:

```js
// Old routes that moved under People keep working: each redirect lands on a
// route App.jsx actually serves.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { REDIRECTS } from './navRedirects'

const app = readFileSync(fileURLToPath(new URL('../App.jsx', import.meta.url)), 'utf8')
const served = new Set([...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]))

describe('REDIRECTS', () => {
  it('moves the old People routes', () => {
    expect(Object.fromEntries(REDIRECTS)).toEqual({
      '/mpg/contacts': '/people/merchants',
      '/bayway/contacts': '/people/borrowers',
      '/bayway/partners': '/people/partners',
      '/activity': '/people/activity',
    })
  })
  it.each(REDIRECTS)('%s lands on a served route', (from, to) => {
    expect(served.has(to)).toBe(true)
  })
})
```

`src/components/PeopleHome.render.test.jsx`:

```jsx
// @vitest-environment jsdom
// /people and /contacts open the tab for the book picked last.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let book = 'bay'
vi.mock('../context/BusinessContext', () => ({ useBusiness: () => ({ book }) }))
const { default: PeopleHome } = await import('./PeopleHome')

let host
function Where() {
  return <div data-where>{useLocation().pathname}</div>
}
async function render(path) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () =>
    createRoot(host).render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/people" element={<PeopleHome />} />
          <Route path="/contacts" element={<PeopleHome />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    ),
  )
}
beforeEach(() => (document.body.innerHTML = ''))

describe('PeopleHome', () => {
  it('opens Borrowers when the last book was Bayway', async () => {
    book = 'bay'
    await render('/people')
    expect(host.querySelector('[data-where]').textContent).toBe('/people/borrowers')
  })
  it('opens Merchants from /contacts when the last book was MPG', async () => {
    book = 'mpg'
    await render('/contacts')
    expect(host.querySelector('[data-where]').textContent).toBe('/people/merchants')
  })
})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/lib/navRedirects.test.js src/components/PeopleHome.render.test.jsx`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement**

`src/lib/navRedirects.js`:

```js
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
```

`src/components/PeopleHome.jsx`:

```jsx
// /people (the nav link) and the old /contacts land on the tab for the book
// picked last on this device: Borrowers for Bayway, Merchants for MPG.
import { Navigate } from 'react-router-dom'
import { useBusiness } from '../context/BusinessContext'

export default function PeopleHome() {
  const book = useBusiness()?.book || 'bay'
  return <Navigate replace to={book === 'mpg' ? '/people/merchants' : '/people/borrowers'} />
}
```

- [ ] **Step 4: Run** `npx vitest run src/components/PeopleHome.render.test.jsx`
Expected: PASS. `navRedirects.test.js` still FAILS the "lands on a served route" cases until Task 5 adds the People routes; that's expected.

- [ ] **Step 5: Commit**

```bash
git add src/lib/navRedirects.js src/lib/navRedirects.test.js src/components/PeopleHome.jsx src/components/PeopleHome.render.test.jsx
git commit -m "feat(nav): redirect table and PeopleHome"
```

---

### Task 5: People and Reports routes in App.jsx

**Files:** Modify `src/App.jsx`

- [ ] **Step 1: Add imports and tab lists** (top of `src/App.jsx`, after the `pathOf` import)

```jsx
import PeopleHome from './components/PeopleHome'
import { REDIRECTS } from './lib/navRedirects'
```

Replace `REPORT_TABS` and add `PEOPLE_TABS`:

```jsx
const REPORT_TABS = [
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
```

- [ ] **Step 2: Replace the routes** between `<Route path="/calendar" .../>` and the Settings `SectionTabs` group with:

```jsx
              <Route path="/calendar" element={<Calendar />} />
              {/* One nav link each; the pages are tabs. */}
              <Route element={<SectionTabs label="Reports" tabs={REPORT_TABS} />}>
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
```

This removes the old `/activity`, `/contacts`, `/mpg/contacts`, `/bayway/contacts`, `/bayway/partners`, `/bayway/loans`, `/bayway/tune-up` route lines; each is now either a tab route above or a redirect. `Contacts` gets a `key` so switching Borrowers ↔ Merchants remounts it with fresh state, as `BookPage` does today.

- [ ] **Step 3: Run the route tests**

Run: `npx vitest run src/lib/navRedirects.test.js src/components/Layout.titles.test.js`
Expected: `navRedirects` PASS. `Layout.titles` FAILS for the new `/people/*` paths (titles come in Task 6).

- [ ] **Step 4: Commit**

```bash
git add src/App.jsx
git commit -m "feat(nav): People section, Reports tabs for Loans and tune-up, redirects"
```

---

### Task 6: Titles, the top-bar chip and phone tabs

**Files:** Modify `src/components/Layout.jsx`, `src/components/Layout.titles.test.js`; Create `src/components/Layout.nav.render.test.jsx`

- [ ] **Step 1: Write the failing tests**

Append to `src/components/Layout.titles.test.js`:

```js
describe('titles after the slim-down', () => {
  it.each([
    ['/', 'Today'],
    ['/people', 'People'],
    ['/people/borrowers', 'Borrowers'],
    ['/people/merchants', 'Merchants'],
    ['/people/partners', 'Partners'],
    ['/people/activity', 'Activity'],
    ['/bayway/tune-up', 'Friday tune-up'],
  ])('%s is %s', (path, title) => {
    expect(pageTitle(path)).toBe(title)
  })
})
```

Create `src/components/Layout.nav.render.test.jsx`:

```jsx
// @vitest-environment jsdom
// Phone bottom tabs (Today, Pipeline, People, Calendar, More) and the locked
// chip in the phone bar on one-book pages.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let auth = { role: 'owner', isDemoMode: false }
vi.mock('../lib/supabase', () => ({ isDemoMode: false, supabase: null }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ signOut: () => {}, ...auth }) }))
vi.mock('../context/BusinessContext', () => ({ useBusiness: () => ({ biz: 'all', book: 'bay', setBiz: () => {}, setBook: () => {} }) }))
vi.mock('../lib/usePriorityQueue', () => ({ usePriorityQueue: () => ({ queue: [], rules: {} }) }))
vi.mock('../lib/useSyncHealth', () => ({ useSyncHealth: () => null }))
vi.mock('./SearchPalette', () => ({ default: () => null, openSearch: () => {} }))
vi.mock('./NewMenu', () => ({ default: () => null }))
vi.mock('./PostCallHost', () => ({ default: () => null }))
vi.mock('./ReminderHost', () => ({ default: () => null }))
vi.mock('./LogVisitHost', () => ({ default: () => null }))
vi.mock('./PersonSheet', () => ({ PersonSheetHost: () => null }))

const { default: Layout } = await import('./Layout')

let host
async function render(path) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () =>
    createRoot(host).render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="*" element={<div>page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    ),
  )
}
const tabs = () => [...host.querySelectorAll('nav[aria-label="Tabs"] a, nav[aria-label="Tabs"] button')].map((el) => el.textContent)
beforeEach(() => {
  document.body.innerHTML = ''
  auth = { role: 'owner', isDemoMode: false }
})

describe('phone tabs', () => {
  it('shows Today, Pipeline, People, Calendar and More for the owner', async () => {
    await render('/')
    expect(tabs()).toEqual(['Today', 'Pipeline', 'People', 'Calendar', 'More'])
  })
  it('lights People on an old activity route', async () => {
    await render('/bayway/activity')
    expect(host.querySelector('nav[aria-label="Tabs"] a[aria-current="page"]').textContent).toBe('People')
  })
  it('gives the assistant Workbench, Pipeline and More', async () => {
    auth = { role: 'assistant', isDemoMode: false }
    await render('/workbench')
    expect(tabs()).toEqual(['Workbench', 'Pipeline', 'More'])
  })
  it('More opens the menu', async () => {
    await render('/')
    const more = [...host.querySelectorAll('nav[aria-label="Tabs"] button')].find((b) => b.textContent === 'More')
    await act(async () => more.click())
    expect(document.querySelector('[aria-label="Menu"]')).not.toBeNull()
  })
})

describe('locked chip', () => {
  it('replaces the switch on People > Borrowers', async () => {
    await render('/people/borrowers')
    expect(host.querySelector('[data-locked-book="bay"]')).not.toBeNull()
  })
})
```

Note: the phone tab bar's `aria-label` changes from `"Main"` to `"Tabs"` so it no longer shares a name with the sidebar's `nav[aria-label="Main"]`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/components/Layout.titles.test.js src/components/Layout.nav.render.test.jsx`
Expected: FAIL (old titles, old tabs, no chip). If the Layout render test fails on an unmocked import, mock that module the same way as the others above and continue.

- [ ] **Step 3: Implement titles** (in `src/components/Layout.jsx`, the `TITLES` array)

Change the first entry and add the People and tune-up entries before `[/^\/activity/, 'Activity']`:

```js
  [/^\/$/, 'Today'],
  [/^\/people\/borrowers/, 'Borrowers'],
  [/^\/people\/merchants/, 'Merchants'],
  [/^\/people\/partners/, 'Partners'],
  [/^\/people\/activity/, 'Activity'],
  [/^\/people$/, 'People'],
```

and change `[/^\/bayway\/tune-up/, 'Tune-up']` to `[/^\/bayway\/tune-up/, 'Friday tune-up']`.

- [ ] **Step 4: Implement the chip** (in `src/components/Layout.jsx`)

Imports:

```jsx
import LockedBook from './LockedBook'
import { filterScope, lockedBook } from '../lib/filterScope'
```

(replace the existing `filterScope` import line).

In `MobileBar`, after `const scope = filterScope(pathname)` add `const locked = lockedBook(pathname)`, and replace the switch block with:

```jsx
      {role !== 'assistant' && locked && <LockedBook book={locked} />}
      {role !== 'assistant' && !locked && scope !== 'none' && (
        <div className={`flex-none ${scope === 'book' ? 'w-[132px] max-[379px]:w-[84px]' : 'w-[164px] max-[379px]:w-[124px]'}`}>
          <BusinessFilter compact books={scope === 'book'} />
        </div>
      )}
```

In `TopBar`, the same: `const locked = lockedBook(pathname)` and

```jsx
      {role !== 'assistant' && locked && <LockedBook book={locked} />}
      {role !== 'assistant' && !locked && scope !== 'none' && (
        <div className={scope === 'book' ? 'w-[184px]' : 'w-[248px]'}>
          <BusinessFilter books={scope === 'book'} />
        </div>
      )}
```

- [ ] **Step 5: Implement the phone tabs** (replace `function BottomNav()` in `src/components/Layout.jsx`)

```jsx
// Phone tab bar (spec 2026-12-10): Today, Pipeline, People, Calendar, More.
// More opens the same menu as the top-left button. The assistant gets her
// Workbench in place of the pages she can't open.
const TAB_LINKS = [
  { to: '/', label: 'Today', icon: 'home', on: (p) => p === '/' },
  { to: '/pipeline', label: 'Pipeline', icon: 'pipeline', on: (p) => /^\/((mpg|bayway)\/)?pipeline/.test(p) },
  { to: '/people', label: 'People', icon: 'users', on: (p) => /^\/(people|contacts|(mpg|bayway)\/(contacts|activity|partners)|activity)/.test(p) },
  { to: '/calendar', label: 'Calendar', icon: 'calendar', on: (p) => p.startsWith('/calendar') },
]
const ASSISTANT_TAB = { to: '/workbench', label: 'Workbench', icon: 'bench', on: (p) => /^\/(priority|workbench)/.test(p) }

function BottomNav({ onMore }) {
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
          <NavLink key={it.label} to={it.to} aria-current={on ? 'page' : undefined} className={cls(on)}>
            <span aria-hidden="true" className={`mb-0.5 h-[3px] w-5 rounded-full ${on ? 'bg-[color:var(--chrome)]' : 'bg-transparent'}`} />
            <Icon name={it.icon} size={20} strokeWidth={1.9} />
            {it.label}
          </NavLink>
        )
      })}
      <button type="button" onClick={onMore} className={cls(false)}>
        <span aria-hidden="true" className="mb-0.5 h-[3px] w-5" />
        <Icon name="menu" size={20} strokeWidth={1.9} />
        More
      </button>
    </nav>
  )
}
```

and in `Layout()` change `<BottomNav />` to `<BottomNav onMore={() => setMenuOpen(true)} />`.

- [ ] **Step 6: Run and see them pass**

Run: `npx vitest run src/components/Layout.titles.test.js src/components/Layout.nav.render.test.jsx src/lib/filterScope.test.js`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/components/Layout.jsx src/components/Layout.titles.test.js src/components/Layout.nav.render.test.jsx
git commit -m "feat(nav): titles, locked chip in the top bars, phone tabs with More"
```

---

### Task 7: The new sidebar

**Files:** Modify `src/components/Sidebar.jsx`, `src/components/Sidebar.render.test.jsx`

- [ ] **Step 1: Update the tests** (in `src/components/Sidebar.render.test.jsx`, replace the assistant test, the "lists the links in five groups" test and the `it.each` lighting table)

```jsx
  it('shows the assistant Pipeline, Workbench, Tasks and Reference only, with her name and role', async () => {
    auth = { role: 'assistant', userName: 'Shelby Atkinson' }
    await render(<Sidebar />)
    const links = [...host.querySelectorAll('nav[aria-label="Main"] a')].map((a) => a.textContent)
    expect(links).toEqual(['Pipeline', 'Workbench', 'Tasks', 'Reference'])
    expect(host.textContent).toContain('Shelby Atkinson')
    expect(host.textContent).toContain('Assistant')
    expect(host.textContent).not.toContain('Super Admin')
  })
```

```jsx
  it('lists five main links, Saved lists and More', async () => {
    await render(<Sidebar />)
    const links = [...host.querySelectorAll('nav[aria-label="Main"] a')].map((a) => a.textContent)
    expect(links).toEqual(['Today', 'Pipeline', 'People', 'Calendar', 'Reports', 'Workbench', 'Drafts', 'Past clients', 'Tasks', 'Power Dialer', 'Reference', 'Settings'])
    const nav = host.querySelector('nav[aria-label="Main"]')
    expect(nav.textContent).toContain('Saved lists')
    expect(nav.querySelector('details summary').textContent).toContain('More')
    expect(host.querySelector('a[href="/settings"] [data-sync-state="ok"]')).not.toBeNull()
  })

  it('opens More when one of its pages is open', async () => {
    await render(<Sidebar />, '/reference')
    expect(host.querySelector('nav[aria-label="Main"] details').open).toBe(true)
  })

  it('keeps More closed elsewhere', async () => {
    await render(<Sidebar />, '/pipeline')
    expect(host.querySelector('nav[aria-label="Main"] details').open).toBe(false)
  })

  it.each([
    ['/bayway/pipeline', 'Pipeline'],
    ['/people/merchants', 'People'],
    ['/mpg/contacts', 'People'],
    ['/bayway/activity', 'People'],
    ['/bayway/partners', 'People'],
    ['/analytics', 'Reports'],
    ['/bayway/loans', 'Reports'],
    ['/bayway/tune-up', 'Reports'],
    ['/sync', 'Settings'],
    ['/settings', 'Settings'],
    ['/rate', 'Settings'],
    ['/bayway/priority-leads', 'Workbench'],
    ['/bayway/opportunities', 'Past clients'],
    ['/', 'Today'],
  ])('lights the merged link on %s', async (path, label) => {
    await render(<Sidebar />, path)
    expect(current()).toEqual([label])
  })
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/components/Sidebar.render.test.jsx`
Expected: FAIL (old link list).

- [ ] **Step 3: Implement** (in `src/components/Sidebar.jsx`, replace the comment block and `LINKS` with)

```jsx
// Navigation slim-down (spec 2026-12-10): five main links, Saved lists, and
// More at the foot. Pipeline and People follow the business switch; each
// link also lights on the old routes it replaced (/bayway/pipeline,
// /mpg/contacts...). Saved lists are links for now; the Today plan turns
// them into filters over the queue.
const MAIN = [
  { to: '/', icon: 'home', label: 'Today', on: /^\/$/ },
  { to: '/pipeline', icon: 'pipeline', label: 'Pipeline', on: /^\/((mpg|bayway)\/)?pipeline/ },
  { to: '/people', icon: 'users', label: 'People', on: /^\/(people|contacts|activity|(mpg|bayway)\/(contacts|activity|partners))(\/|$)/ },
  { to: '/calendar', icon: 'calendar', label: 'Calendar', on: /^\/calendar/ },
  { to: '/reports', icon: 'reports', label: 'Reports', on: /^\/(reports|analytics|bayway\/(loans|tune-up))/ },
]
const SAVED = [
  { to: '/workbench', icon: 'bench', label: 'Workbench', on: /^\/(workbench|priority|bayway\/priority-leads)/, urgent: true },
  { to: '/bayway/drafts', icon: 'doc', label: 'Drafts', on: /^\/bayway\/drafts/ },
  { to: '/bayway/opportunities', icon: 'star', label: 'Past clients', on: /^\/bayway\/opportunities/ },
]
const MORE = [
  { to: '/tasks', icon: 'tasks', label: 'Tasks', on: /^\/tasks/ },
  { to: '/dialer', icon: 'phone', label: 'Power Dialer', on: /^\/dialer/ },
  { to: '/reference', icon: 'book', label: 'Reference', on: /^\/reference/ },
  { to: '/settings', icon: 'settings', label: 'Settings', on: /^\/(sync|settings|rate)/, sync: true },
]
```

Replace the `<nav aria-label="Main" ...>...</nav>` block in `Sidebar()` with:

```jsx
      <nav aria-label="Main" className="flex flex-1 flex-col gap-3">
        <div className="flex flex-col gap-px">{main.map(renderItem)}</div>
        {saved.length > 0 && (
          <div className="flex flex-col gap-px">
            <GroupLabel>Saved lists</GroupLabel>
            {saved.map(renderItem)}
          </div>
        )}
        {more.length > 0 && (
          <details open={moreOpen} className="group mt-auto flex flex-col gap-px">
            <summary className="flex min-h-[32px] cursor-pointer list-none items-center gap-2.5 rounded-lg px-2.5 text-body font-medium text-muted hover:bg-hoverbg hover:text-[color:var(--text)]">
              <Icon name="menu" size={16} strokeWidth={1.8} />
              <span className="flex-1">More</span>
              <span aria-hidden="true" className="text-caption transition-transform group-open:rotate-180">⌄</span>
            </summary>
            {more.map(renderItem)}
          </details>
        )}
      </nav>
```

and replace the `const groups = LINKS.map(...)` line with:

```jsx
  // The assistant sees only what she can open (lib/roles).
  const allowed = (list) => list.filter((it) => canVisit(role, it.to))
  const main = allowed(MAIN)
  const saved = allowed(SAVED)
  const more = allowed(MORE)
  const moreOpen = more.some((it) => it.on.test(pathname))
  const renderItem = (it) => (
    <Item
      key={it.to}
      onNavigate={onNavigate}
      to={it.to}
      icon={it.icon}
      on={it.on.test(pathname)}
      badge={it.urgent ? urgent || null : null}
      sync={it.sync}
    >
      {it.label}
    </Item>
  )
```

`GroupLabel` loses its `dot` use but keeps the prop (harmless). The `⌄` character is text, not a hex color, so `designSystem.test.js` stays green.

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/components/Sidebar.render.test.jsx src/designSystem.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/Sidebar.jsx src/components/Sidebar.render.test.jsx
git commit -m "feat(nav): five main links, Saved lists, More"
```

---

### Task 8: Roles test and the full check

**Files:** Modify `src/lib/roles.test.js`

- [ ] **Step 1: Add the People routes to the assistant's not-allowed list** (in the "keeps the assistant to Workbench, Tasks and Pipeline" test, extend the second array)

```js
    for (const p of ['/', '/reports', '/analytics', '/bayway/loans', '/settings', '/sync', '/rate', '/calendar', '/contacts', '/activity', '/mpg/pipeline', '/pipelines', '/people', '/people/borrowers', '/people/activity', '/bayway/tune-up']) expect(canVisit('assistant', p)).toBe(false)
```

- [ ] **Step 2: Run the whole suite**

Run: `npx vitest run`
Expected: all files PASS. If any existing test hard-codes an old nav label (`Overview`, `Contacts` link in the sidebar) or the phone tab bar's old `aria-label="Main"`, update that assertion to the new label; don't change app behavior to satisfy an old test.

- [ ] **Step 3: Build**

Run: `npx vite build`
Expected: `✓ built`.

- [ ] **Step 4: Check by hand in demo mode** (`npx vite`, no `.env`)

- Sidebar shows Today, Pipeline, People, Calendar, Reports; Saved lists; More at the foot.
- `/contacts`, `/mpg/contacts`, `/bayway/partners`, `/activity` land on the right People tab.
- People > Borrowers and Reports > Loans show the locked Bayway chip; People > Activity shows the All / MPG / Bayway switch.
- At 390px wide: tabs Today, Pipeline, People, Calendar, More; More opens the menu.

- [ ] **Step 5: Commit**

```bash
git add src/lib/roles.test.js
git commit -m "test(nav): assistant can't open People or the new Reports tabs"
```
