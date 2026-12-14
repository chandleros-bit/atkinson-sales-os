// Every page in App.jsx names itself in the phone top bar, so a new route
// can't ship showing the fallback "Atkinson Sales OS".
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

vi.mock('../lib/supabase', () => ({ isDemoMode: true, supabase: {} }))
const { pageTitle } = await import('./Layout')

const app = readFileSync(fileURLToPath(new URL('../App.jsx', import.meta.url)), 'utf8')
const routes = [...app.matchAll(/path="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((p) => !['/login', '/accept-invite', '*'].includes(p))
  .map((p) => p.replace(/:[^/]+/g, 'x'))

describe('pageTitle', () => {
  it('finds the routes', () => {
    expect(routes.length).toBeGreaterThan(25)
  })

  it.each(routes)('%s has a title', (path) => {
    expect(pageTitle(path)).not.toBe('Atkinson Sales OS')
  })

  it('names the dialer pages apart', () => {
    expect(pageTitle('/dialer')).toBe('Power Dialer')
    expect(pageTitle('/dialer/queue')).toBe('Ready to Push')
    expect(pageTitle('/dialer/settings')).toBe('Dialer settings')
    expect(pageTitle('/dialer/abc-123')).toBe('Power Dialer')
  })
})

describe('titles after the slim-down', () => {
  it.each([
    ['/', 'Today'],
    ['/people', 'People'],
    ['/people/borrowers', 'Borrowers'],
    ['/people/merchants', 'Merchants'],
    ['/people/partners', 'Partners'],
    ['/people/activity', 'Activity'],
    ['/bayway/tune-up', 'Friday tune-up'],
    ['/bayway/opportunities', 'Past clients'],
  ])('%s is %s', (path, title) => {
    expect(pageTitle(path)).toBe(title)
  })
})
