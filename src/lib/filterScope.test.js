import { describe, it, expect } from 'vitest'
import { filterScope, lockedBook } from './filterScope'

describe('filterScope', () => {
  it('follows All / MPG / Bayway on the cross-book pages', () => {
    for (const p of ['/', '/workbench', '/priority', '/calendar', '/tasks', '/activity', '/reports', '/analytics']) {
      expect(filterScope(p)).toBe('all')
    }
  })
  it('picks one book on Pipeline and Contacts', () => {
    expect(filterScope('/pipeline')).toBe('book')
    expect(filterScope('/contacts')).toBe('book')
  })
  it('hides the switch where it would do nothing', () => {
    for (const p of ['/bayway/loans', '/bayway/pipeline', '/mpg/contacts', '/bayway/priority-leads', '/reference', '/rate', '/settings', '/sync']) {
      expect(filterScope(p)).toBe('none')
    }
  })
})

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
    expect(filterScope(path)).toBe('none')
  })
  it.each(['/', '/pipeline', '/people/activity', '/calendar', '/reports', '/settings', '/reference'])('%s is not locked', (path) => {
    expect(lockedBook(path)).toBeNull()
  })
})
