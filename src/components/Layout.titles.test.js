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
    ['/', 'Home'],
    ['/today', 'Today'],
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

describe('the record page title', () => {
  it('names a person page without taking the People tabs', () => {
    expect(pageTitle('/people/0b9a3c2e-1f5d-4a8b-9c7e-2d4f6a8b0c1e')).toBe('Person')
    expect(pageTitle('/people/borrowers')).toBe('Borrowers')
    expect(pageTitle('/people/activity')).toBe('Activity')
  })
})
