// @vitest-environment jsdom
// Home lives at /, Today at /today, for the owner; old /?list= links land on
// Today's list. The assistant is still sent to her
// Workbench, the old Workbench paths still open it, and Reports gets a Month tab.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let auth = { isAuthed: true, loading: false, role: 'owner' }
vi.mock('./context/AuthContext', () => ({ AuthProvider: ({ children }) => children, useAuth: () => auth }))
vi.mock('./context/BusinessContext', () => ({ BusinessProvider: ({ children }) => children, useBusiness: () => ({ biz: 'all', book: 'bay' }) }))
vi.mock('./components/Layout', async () => {
  const { Outlet } = await import('react-router-dom')
  return { default: () => <Outlet /> }
})
vi.mock('./pages/Login', () => ({ default: () => <div data-page="login" /> }))
vi.mock('./pages/AcceptInvite', () => ({ default: () => <div data-page="invite" /> }))
vi.mock('./pages/Overview', () => ({ default: () => <div data-page="overview" /> }))
vi.mock('./pages/Today', () => ({ default: () => <div data-page="today" /> }))
vi.mock('./pages/Home', () => ({ default: () => <div data-page="home" /> }))
vi.mock('./pages/Workbench', () => ({ default: () => <div data-page="workbench" /> }))
vi.mock('./pages/Reports', () => ({ default: () => <div data-page="reports" /> }))
vi.mock('./pages/Analytics', () => ({ default: () => <div data-page="analytics" /> }))
vi.mock('./pages/Loans', () => ({ default: () => <div data-page="loans" /> }))
vi.mock('./pages/TuneUp', () => ({ default: () => <div data-page="tuneup" /> }))

const { default: App } = await import('./App')

let host
async function render(path) {
  window.history.pushState({}, '', path)
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<App />))
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}
const page = () => host.querySelector('[data-page]')?.getAttribute('data-page')

beforeEach(() => {
  document.body.innerHTML = ''
  auth = { isAuthed: true, loading: false, role: 'owner' }
})

describe('routes', () => {
  it('opens Home at / and Today at /today for the owner', async () => {
    await render('/')
    expect(page()).toBe('home')
    await render('/today')
    expect(page()).toBe('today')
  })
  it('sends an old /?list= link to that list on Today', async () => {
    await render('/?list=quiet')
    expect(page()).toBe('today')
    expect(window.location.pathname + window.location.search).toBe('/today?list=quiet')
  })
  it('sends the assistant from / to her Workbench', async () => {
    auth = { ...auth, role: 'assistant' }
    await render('/')
    expect(page()).toBe('workbench')
    expect(window.location.pathname).toBe('/workbench')
  })
  it.each(['/workbench', '/priority'])('still opens the Workbench at %s', async (path) => {
    await render(path)
    expect(page()).toBe('workbench')
  })
  it('lets the assistant keep /workbench', async () => {
    auth = { ...auth, role: 'assistant' }
    await render('/workbench')
    expect(page()).toBe('workbench')
  })
  it('keeps the assistant out of the Month tab', async () => {
    auth = { ...auth, role: 'assistant' }
    await render('/reports/month')
    expect(page()).toBe('workbench')
  })
})

describe('Reports Month tab', () => {
  it('shows the month overview first among the Reports tabs', async () => {
    await render('/reports/month')
    expect(page()).toBe('overview')
    const tabs = [...host.querySelectorAll('nav[aria-label="Reports"] a')]
    expect(tabs.map((a) => a.textContent)).toEqual(['Month', 'Scoreboard', 'Analytics', 'Loans', 'Friday tune-up'])
    expect(tabs[0].getAttribute('aria-current')).toBe('page')
  })
  it('keeps the Scoreboard at /reports', async () => {
    await render('/reports')
    expect(page()).toBe('reports')
    expect(host.querySelector('nav[aria-label="Reports"] a[aria-current="page"]').textContent).toBe('Scoreboard')
  })
})
