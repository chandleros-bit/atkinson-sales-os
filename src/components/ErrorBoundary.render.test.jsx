// @vitest-environment jsdom
// A render crash shows a card with Reload instead of a blank page, reports
// the error once, and clears when the route (resetKey) changes.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const reported = []
vi.mock('../lib/reportError', () => ({ reportError: (e, ctx) => reported.push([e.message, ctx]) }))

const { default: ErrorBoundary } = await import('./ErrorBoundary')

function Boom({ when }) {
  if (when) throw new Error('row.name is undefined')
  return <p data-ok>fine</p>
}

describe('ErrorBoundary', () => {
  let host
  let root
  let quiet
  beforeEach(() => {
    reported.length = 0
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    // React logs caught render errors to console.error; keep the run readable.
    quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    quiet.mockRestore()
  })

  it('renders its children when nothing throws', async () => {
    await act(async () => root.render(<ErrorBoundary resetKey="/"><Boom /></ErrorBoundary>))
    expect(host.querySelector('[data-ok]')).not.toBe(null)
    expect(host.querySelector('[data-crash]')).toBe(null)
  })

  it('shows a page card with Reload and a way home, and reports the crash once', async () => {
    await act(async () => root.render(<ErrorBoundary resetKey="/loans"><Boom when /></ErrorBoundary>))
    const card = host.querySelector('[data-crash="page"]')
    expect(card).not.toBe(null)
    expect(card.getAttribute('role')).toBe('alert')
    expect(card.textContent).toContain("Couldn't show this page.")
    expect([...card.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Reload'])
    expect(card.querySelector('a[href="/"]').textContent).toBe('Go to Overview')
    // Code-level text stays out of the card body; Details shows the friendly version.
    expect(card.querySelector('details').textContent).toContain('Something went wrong loading this')
    expect(reported).toHaveLength(1)
    expect(reported[0][0]).toBe('row.name is undefined')
    expect(reported[0][1]).toMatchObject({ scope: 'page', path: '/loans' })
  })

  it('clears the card when the route changes', async () => {
    await act(async () => root.render(<ErrorBoundary resetKey="/loans"><Boom when /></ErrorBoundary>))
    expect(host.querySelector('[data-crash]')).not.toBe(null)
    await act(async () => root.render(<ErrorBoundary resetKey="/tasks"><Boom /></ErrorBoundary>))
    expect(host.querySelector('[data-crash]')).toBe(null)
    expect(host.querySelector('[data-ok]')).not.toBe(null)
  })

  it('uses the app wording at the top level', async () => {
    await act(async () => root.render(<ErrorBoundary scope="app"><Boom when /></ErrorBoundary>))
    expect(host.querySelector('[data-crash="app"]').textContent).toContain("Couldn't load Sales OS.")
    expect(reported[0][1]).toMatchObject({ scope: 'app' })
  })
})
