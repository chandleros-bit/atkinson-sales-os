import { describe, it, expect } from 'vitest'
import { safeReturnTo, pathOf } from './returnTo'

describe('safeReturnTo', () => {
  it('keeps an in-app path, query and hash included', () => {
    expect(safeReturnTo('/bayway/loans')).toBe('/bayway/loans')
    expect(safeReturnTo('/workbench?list=calls#top')).toBe('/workbench?list=calls#top')
  })

  it('falls back for anything that could leave the app', () => {
    expect(safeReturnTo('https://evil.example')).toBe('/')
    expect(safeReturnTo('//evil.example')).toBe('/')
    expect(safeReturnTo('/\\evil.example')).toBe('/')
    expect(safeReturnTo('/\tfoo')).toBe('/')
    expect(safeReturnTo('javascript:alert(1)')).toBe('/')
  })

  it('never returns to a sign-in screen', () => {
    expect(safeReturnTo('/login')).toBe('/')
    expect(safeReturnTo('/login?x=1')).toBe('/')
    expect(safeReturnTo('/accept-invite')).toBe('/')
    expect(safeReturnTo('/logins-report')).toBe('/logins-report')
  })

  it('uses the fallback for missing values', () => {
    expect(safeReturnTo(undefined)).toBe('/')
    expect(safeReturnTo(null, '/tasks')).toBe('/tasks')
    expect(safeReturnTo(42)).toBe('/')
  })
})

describe('pathOf', () => {
  it('joins pathname, search and hash', () => {
    expect(pathOf({ pathname: '/a', search: '?b=1', hash: '#c' })).toBe('/a?b=1#c')
    expect(pathOf({ pathname: '/a' })).toBe('/a')
  })
})
