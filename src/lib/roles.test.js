import { describe, it, expect } from 'vitest'
import { canVisit, homeFor, quickActionsFor, ASSISTANT_QUICK_ACTIONS, roleLabel } from './roles'

describe('roles', () => {
  it('lets the owner go anywhere', () => {
    expect(canVisit('owner', '/')).toBe(true)
    expect(canVisit('owner', '/reports')).toBe(true)
  })
  it('keeps the assistant to Workbench, Tasks and Pipeline', () => {
    for (const p of ['/workbench', '/priority', '/tasks', '/pipeline', '/bayway/pipeline', '/reference']) expect(canVisit('assistant', p)).toBe(true)
    for (const p of ['/', '/reports', '/analytics', '/bayway/loans', '/settings', '/sync', '/rate', '/calendar', '/contacts', '/activity', '/mpg/pipeline', '/pipelines', '/people', '/people/borrowers', '/people/activity', '/bayway/tune-up']) expect(canVisit('assistant', p)).toBe(false)
  })
  it('keeps the assistant out of every People and one-book tab', () => {
    for (const p of ['/people', '/people/borrowers', '/people/merchants', '/people/partners', '/people/activity', '/mpg/activity', '/bayway/partners', '/bayway/tune-up']) expect(canVisit('assistant', p)).toBe(false)
  })
  it('lets nobody in without a role', () => {
    expect(canVisit(null, '/workbench')).toBe(false)
  })
  it('sends each role home', () => {
    expect(homeFor('owner')).toBe('/')
    expect(homeFor('assistant')).toBe('/workbench')
  })
  it('narrows Quick Actions for the assistant only', () => {
    expect(ASSISTANT_QUICK_ACTIONS).toEqual(['note', 'followup', 'done'])
    expect(quickActionsFor('owner', undefined)).toBe(undefined)
    expect(quickActionsFor('owner', ['call'])).toEqual(['call'])
    expect(quickActionsFor('assistant', undefined)).toEqual(['note', 'followup', 'done'])
    expect(quickActionsFor('assistant', ['call', 'note'])).toEqual(['note'])
  })
  it('labels the role', () => {
    expect(roleLabel('owner')).toBe('Super Admin')
    expect(roleLabel('assistant')).toBe('Assistant')
  })
})

describe('record page route', () => {
  it('the assistant can open a person', () => {
    expect(canVisit('assistant', '/people/0b9a3c2e-1f5d-4a8b-9c7e-2d4f6a8b0c1e')).toBe(true)
    expect(canVisit('assistant', '/people/borrowers')).toBe(false)
  })
  it('only a single contact id, nothing after it', () => {
    expect(canVisit('assistant', '/people/0b9a3c2e-1f5d-4a8b-9c7e-2d4f6a8b0c1e/x')).toBe(false)
    expect(canVisit('assistant', '/people/0B9A3C2E-1F5D-4A8B-9C7E-2D4F6A8B0C1E')).toBe(true)
    expect(canVisit('assistant', '/people/0b9a3c2e-1f5d-4a8b-9c7e-2d4f6a8b0c1e/')).toBe(true)
    expect(canVisit('assistant', '/people/merchants')).toBe(false)
    expect(canVisit('assistant', '/people/partners')).toBe(false)
    expect(canVisit('assistant', '/people/activity')).toBe(false)
  })
})
