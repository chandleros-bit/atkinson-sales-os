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
