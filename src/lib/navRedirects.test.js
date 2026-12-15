// Old routes that moved under People keep working: each redirect lands on a
// route App.jsx actually serves.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { REDIRECTS, peopleHref } from './navRedirects'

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

describe('peopleHref', () => {
  it('stays put when already inside People', () => {
    for (const p of ['/people/merchants', '/people/partners', '/mpg/activity', '/bayway/activity']) expect(peopleHref(p)).toBe(p)
  })
  it('points at /people from one person\'s record page, so People still goes somewhere', () => {
    for (const p of ['/people/0b9a3c2e-1f5d-4a8b-9c7e-2d4f6a8b0c1e', '/people/d1']) expect(peopleHref(p)).toBe('/people')
  })
  it('points at /people from anywhere else', () => {
    for (const p of ['/', '/pipeline', '/people', '/reports', '/bayway/loans']) expect(peopleHref(p)).toBe('/people')
  })
})
