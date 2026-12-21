// @vitest-environment jsdom
// Phone bottom tabs (Home, Today, Pipeline, People, Calendar, More) and the locked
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
vi.mock('./RecordHost', () => ({ RecordHost: () => null }))

const { default: Layout } = await import('./Layout')
const { showToast } = await import('./Toaster')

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
  it('shows Home, Today, Pipeline, People, Calendar and More for the owner', async () => {
    await render('/')
    expect(tabs()).toEqual(['Home', 'Today', 'Pipeline', 'People', 'Calendar', 'More'])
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
  it('People tab stays put inside People and More announces its dialog', async () => {
    await render('/people/merchants')
    expect(host.querySelector('nav[aria-label="Tabs"] a[aria-current="page"]').getAttribute('href')).toBe('/people/merchants')
    const more = [...host.querySelectorAll('nav[aria-label="Tabs"] button')].find((b) => b.textContent === 'More')
    expect(more.getAttribute('aria-haspopup')).toBe('dialog')
    expect(more.getAttribute('aria-expanded')).toBe('false')
    await act(async () => more.click())
    expect(more.getAttribute('aria-expanded')).toBe('true')
  })
  it('More opens the menu', async () => {
    await render('/')
    const more = [...host.querySelectorAll('nav[aria-label="Tabs"] button')].find((b) => b.textContent === 'More')
    await act(async () => more.click())
    expect(document.querySelector('[aria-label="Menu"]')).not.toBeNull()
  })
})

describe('locked chip', () => {
  it('is absent for the assistant on /bayway/pipeline', async () => {
    auth = { role: 'assistant', isDemoMode: false }
    await render('/bayway/pipeline')
    expect(host.querySelector('[data-locked-book]')).toBeNull()
  })
  it('replaces the switch on People > Borrowers', async () => {
    await render('/people/borrowers')
    expect(host.querySelector('[data-locked-book="bay"]')).not.toBeNull()
  })
})

describe('the record page (/people/:id)', () => {
  const tabBar = () => host.querySelector('nav[aria-label="Tabs"]')
  const toasts = () => host.querySelector('[data-toast]').parentElement
  it('hides the phone tab bar there (the record has its own thumb bar)', async () => {
    await render('/people/0b9a3c2e-1f5d-4a8b-9c7e-2d4f6a8b0c1e')
    expect(tabBar()).toBeNull()
  })
  it('keeps the tab bar on the People tabs', async () => {
    for (const p of ['/people/borrowers', '/people/merchants', '/people/partners', '/people/activity', '/people']) {
      document.body.innerHTML = ''
      await render(p)
      expect(tabBar()).not.toBeNull()
    }
  })
  it('lifts toasts above the thumb bar there while it shows (under 640px), back down from sm', async () => {
    await render('/people/c1')
    await act(async () => showToast({ tone: 'error', text: 'Not saved' }))
    const cls = toasts().className.split(/\s+/)
    expect(cls).toContain('bottom-[calc(88px+env(safe-area-inset-bottom))]')
    expect(cls).toContain('sm:bottom-4')
    expect(cls).not.toContain('md:bottom-4')
    document.body.innerHTML = ''
    await render('/pipeline')
    await act(async () => showToast({ tone: 'error', text: 'Not saved' }))
    expect(toasts().className).toContain('sm:bottom-4')
  })
})
