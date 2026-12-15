// @vitest-environment jsdom
// The left nav: five main links, Saved lists and More, each lit on its own pages and on the old per-book
// routes it replaced; Settings carries the sync dot. BookPage: the merged
// Pipeline / Contacts page shows the book the business switch picked, with no
// toggle of its own.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let filter = 'all'
let book = 'bay'
vi.mock('../lib/supabase', () => ({ isDemoMode: false, supabase: null }))
let auth = { role: 'owner' }
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ signOut: () => {}, isDemoMode: false, ...auth }) }))
vi.mock('../context/BusinessContext', () => ({ useBusiness: () => ({ biz: filter, book }) }))
let pq = []
let replyRows = []
let snoozeRows = []
vi.mock('../lib/useReplies', () => ({ useReplies: () => replyRows }))
vi.mock('../lib/snooze', async (orig) => ({ ...(await orig()), loadSnoozes: async () => snoozeRows }))
vi.mock('../lib/usePriorityQueue', () => ({ usePriorityQueue: () => ({ queue: pq }) }))
vi.mock('../lib/useSyncHealth', () => ({ useSyncHealth: () => ({ fub: { finished_at: new Date().toISOString(), status: 'ok' } }) }))
vi.mock('../lib/syncHealth', () => ({ syncHealth: () => ({ state: 'ok', text: 'Synced 2m ago', detail: [] }) }))
vi.mock('./SearchPalette', () => ({ openSearch: () => {} }))
vi.mock('./NewMenu', () => ({ default: () => null }))

const { default: Sidebar } = await import('./Sidebar')
const { default: BookPage } = await import('./BookPage')

let host
async function render(ui, path = '/') {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>))
  return host
}
const current = () => [...host.querySelectorAll('nav[aria-label="Main"] a[aria-current="page"]')].map((a) => a.textContent)

beforeEach(() => {
  document.body.innerHTML = ''
  filter = 'all'
  book = 'bay'
  auth = { role: 'owner' }
  pq = []
  replyRows = []
  snoozeRows = []
  localStorage.clear()
})

describe('Sidebar', () => {
  it('shows the assistant Pipeline, Workbench, Tasks and Reference only, with her name and role', async () => {
    auth = { role: 'assistant', userName: 'Shelby Atkinson' }
    await render(<Sidebar />)
    const links = [...host.querySelectorAll('nav[aria-label="Main"] a')].map((a) => a.textContent)
    expect(links).toEqual(['Pipeline', 'Workbench', 'Tasks', 'Reference'])
    expect(host.textContent).toContain('Shelby Atkinson')
    expect(host.textContent).toContain('Assistant')
    expect(host.textContent).not.toContain('Super Admin')
  })

  it('groups Saved lists with a label for the owner', async () => {
    await render(<Sidebar />)
    expect(host.querySelector('[aria-label="Saved lists"]')).not.toBeNull()
  })

  it('shows the owner by their name from user_roles, Super Admin', async () => {
    auth = { role: 'owner', userName: 'Dana Reyes' }
    await render(<Sidebar />)
    expect(host.textContent).toContain('Dana Reyes')
    expect(host.textContent).toContain('Super Admin')
  })

  it('falls back to the sign-in email when no name is set', async () => {
    auth = { role: 'owner', userName: null, session: { user: { email: 'dana@example.com' } } }
    await render(<Sidebar />)
    expect(host.textContent).toContain('dana@example.com')
  })

  it('lists five main links, Saved lists and More', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T10:00:00')) // Saturday: no day theme
    await render(<Sidebar />)
    vi.useRealTimers()
    const links = [...host.querySelectorAll('nav[aria-label="Main"] a')].map((a) => a.textContent)
    expect(links).toEqual(['Today', 'Pipeline', 'People', 'Calendar', 'Reports', 'Calls', 'Files', 'Partners', "Today's theme", 'Going quiet', 'Past clients', 'Drafts', 'Tasks', 'Power Dialer', 'Reference', 'Settings'])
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
    ['/reports/month', 'Reports'],
    ['/bayway/opportunities', 'Past clients'],
    ['/bayway/drafts', 'Drafts'],
    ['/workbench', 'Today'],
    ['/priority', 'Today'],
    ['/bayway/priority-leads', 'Today'],
    ['/', 'Today'],
  ])('lights the merged link on %s', async (path, label) => {
    await render(<Sidebar />, path)
    expect(current()).toEqual([label])
  })
})

describe('saved lists are Today filters', () => {
  const ORDER = ['/?list=calls', '/?list=files', '/?list=partners', '/?list=theme', '/?list=quiet', '/?list=past_clients', '/?list=drafts']
  it('links each saved list to /?list=', async () => {
    await render(<Sidebar />, '/')
    const saved = host.querySelector('[aria-label="Saved lists"]')
    expect([...saved.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(ORDER)
  })
  it('marks the open list, not Today, when a filter is on', async () => {
    await render(<Sidebar />, '/?list=files')
    expect(host.querySelector('a[href="/?list=files"]').getAttribute('aria-current')).toBe('page')
    expect(host.querySelector('a[href="/"]').getAttribute('aria-current')).toBeNull()
    expect(current()).toEqual(['Files'])
  })
  it('lights Today alone on a bare /', async () => {
    await render(<Sidebar />, '/')
    expect(current()).toEqual(['Today'])
  })
  it('lights Today for a list name it does not know', async () => {
    await render(<Sidebar />, '/?list=nope')
    expect(current()).toEqual(['Today'])
  })
  it('shows the assistant her act-now badge on Workbench', async () => {
    auth = { role: 'assistant' }
    pq = [{ bucket: 'new_lead' }, { bucket: 'overdue' }, { bucket: 'later' }]
    await render(<Sidebar />)
    expect(host.querySelector('a[href="/workbench"]').textContent).toBe('Workbench2')
  })
  it('does not light a list off Today', async () => {
    await render(<Sidebar />, '/reports?list=files')
    expect(host.querySelector('a[href="/?list=files"]').getAttribute('aria-current')).toBeNull()
  })
  it('names the theme link after the day theme when there is one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-09T10:00:00')) // Wednesday: Past clients
    await render(<Sidebar />)
    vi.useRealTimers()
    expect(host.querySelector('a[href="/?list=theme"]').textContent).toBe('Theme: Past clients')
  })
  it('keeps the plain label on a weekend', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T10:00:00')) // Saturday
    await render(<Sidebar />)
    vi.useRealTimers()
    expect(host.querySelector('a[href="/?list=theme"]').textContent).toBe("Today's theme")
  })
  it('gives the assistant Workbench and no saved list filters', async () => {
    auth = { role: 'assistant' }
    await render(<Sidebar />)
    expect(host.querySelector('a[href^="/?list="]')).toBeNull()
    expect(host.querySelector('a[href="/workbench"]').textContent).toBe('Workbench')
  })
  it('lights Workbench for the assistant on /workbench', async () => {
    auth = { role: 'assistant' }
    await render(<Sidebar />, '/workbench')
    expect(current()).toEqual(['Workbench'])
  })
})

describe('BookPage', () => {
  const Page = ({ biz }) => <div data-page>{biz}</div>

  it('shows the picked book and has no toggle of its own', async () => {
    book = 'mpg'
    await render(<BookPage page={Page} />, '/pipeline')
    expect(host.querySelector('[role="tablist"]')).toBeNull()
    expect(host.querySelector('[data-page]').textContent).toBe('mpg')
  })
})

describe('Today badge', () => {
  const badge = () => host.querySelector('a[href="/"] [data-badge]')?.textContent ?? null
  it('counts replies with the urgent leads', async () => {
    replyRows = [{ id: 'e1', business_id: 'bay' }, { id: 'e2', business_id: 'bay' }]
    await render(<Sidebar />, '/pipeline')
    expect(badge()).toBe('2')
    pq = [{ bucket: 'new_lead' }]
    await render(<Sidebar />, '/pipeline')
    expect(badge()).toBe('3')
  })
  it('leaves out replies that are done or snoozed, and shows no badge at zero', async () => {
    replyRows = [{ id: 'e1', business_id: 'bay' }, { id: 'e2', business_id: 'bay' }]
    snoozeRows = [{ item_key: 'reply:e1', until: '9999-12-31T00:00:00Z' }, { item_key: 'reply:e2', until: new Date(Date.now() + 3600_000).toISOString() }]
    await render(<Sidebar />, '/pipeline')
    expect(badge()).toBeNull()
    snoozeRows = [{ item_key: 'reply:e1', until: new Date(Date.now() - 3600_000).toISOString() }]
    await render(<Sidebar />, '/pipeline')
    expect(badge()).toBe('2')
  })
  it('counts only the viewed book', async () => {
    filter = 'mpg'
    replyRows = [{ id: 'e1', business_id: 'bay' }, { id: 'e2', business_id: 'mpg' }]
    await render(<Sidebar />, '/pipeline')
    expect(badge()).toBe('1')
  })
  it('does not change the assistant\'s Workbench badge', async () => {
    auth = { role: 'assistant' }
    pq = [{ bucket: 'new_lead' }]
    replyRows = [{ id: 'e1', business_id: 'bay' }]
    await render(<Sidebar />)
    expect(host.querySelector('a[href="/workbench"]').textContent).toBe('Workbench1')
  })
})
