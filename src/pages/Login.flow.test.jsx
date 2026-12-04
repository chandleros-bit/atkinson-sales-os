// @vitest-environment jsdom
// Sign-in sends you back where you were headed, and /login steps aside when
// you're already signed in.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const auth = { signIn: vi.fn(async () => null), isAuthed: false, loading: false }
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../lib/supabase', () => ({ isDemoMode: false, supabase: { auth: {} } }))

const { default: Login } = await import('./Login')

function Where() {
  const { pathname, search } = useLocation()
  return <div data-where="">{pathname + search}</div>
}

let mounted = []
afterEach(async () => {
  for (const { root, host } of mounted) {
    await act(async () => root.unmount())
    host.remove()
  }
  mounted = []
})

async function renderAt(entry) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push({ root, host })
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    ),
  )
  return host
}

const type = (input, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

beforeEach(() => {
  auth.isAuthed = false
  auth.loading = false
  auth.signIn = vi.fn(async () => null)
})

describe('Login', () => {
  it('is a form, so Enter and password managers submit it', async () => {
    const host = await renderAt('/login')
    const form = host.querySelector('form')
    expect(form).not.toBe(null)
    await act(async () => {
      type(host.querySelector('#email'), 'a@b.co')
      type(host.querySelector('#password'), 'pw')
    })
    await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(auth.signIn).toHaveBeenCalledWith('a@b.co', 'pw')
  })

  it('goes back to the page you were headed to after signing in', async () => {
    const host = await renderAt({ pathname: '/login', state: { from: '/bayway/loans?tab=open' } })
    await act(async () => {
      type(host.querySelector('#email'), 'a@b.co')
      type(host.querySelector('#password'), 'pw')
    })
    await act(async () => host.querySelector('form').requestSubmit())
    expect(host.querySelector('[data-where]').textContent).toBe('/bayway/loans?tab=open')
  })

  it('ignores a destination outside the app', async () => {
    const host = await renderAt({ pathname: '/login', state: { from: '//evil.example' } })
    await act(async () => {
      type(host.querySelector('#email'), 'a@b.co')
      type(host.querySelector('#password'), 'pw')
    })
    await act(async () => host.querySelector('form').requestSubmit())
    expect(host.querySelector('[data-where]').textContent).toBe('/')
  })

  it('announces a sign-in error', async () => {
    auth.signIn = vi.fn(async () => ({ message: 'Invalid login credentials' }))
    const host = await renderAt('/login')
    await act(async () => {
      type(host.querySelector('#email'), 'a@b.co')
      type(host.querySelector('#password'), 'bad')
    })
    await act(async () => host.querySelector('form').requestSubmit())
    expect(host.querySelector('[role="alert"]').textContent).toMatch(/Invalid login credentials/)
  })

  it('sends you on when you are already signed in', async () => {
    auth.isAuthed = true
    const host = await renderAt({ pathname: '/login', state: { from: '/tasks' } })
    expect(host.querySelector('form')).toBe(null)
    expect(host.querySelector('[data-where]').textContent).toBe('/tasks')
  })
})
