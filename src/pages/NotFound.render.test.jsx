// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const auth = { role: 'owner' }
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))

const { default: NotFound } = await import('./NotFound')

async function renderAt(path) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<MemoryRouter initialEntries={[path]}><NotFound /></MemoryRouter>))
  return host
}

describe('NotFound', () => {
  it('names the missing address and links home', async () => {
    const host = await renderAt('/bayway/old-page')
    expect(host.textContent).toMatch(/Page not found/)
    expect(host.textContent).toMatch('/bayway/old-page')
    expect(host.querySelector('a').getAttribute('href')).toBe('/')
  })

  it("sends the assistant to the Workbench, their home", async () => {
    auth.role = 'assistant'
    const host = await renderAt('/nope')
    const link = host.querySelector('a')
    expect(link.getAttribute('href')).toBe('/workbench')
    expect(link.textContent).toBe('Go to Workbench')
  })
})
