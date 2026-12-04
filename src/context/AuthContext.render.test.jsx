// @vitest-environment jsdom
// Sign-in state never sticks on "Loading…": when the stored session can't be
// read (storage blocked, network down), the app treats it as signed out.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const auth = { getSession: null }
vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    auth: {
      getSession: () => auth.getSession(),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
  },
}))

const { AuthProvider, useAuth } = await import('./AuthContext')

let seen
function Probe() {
  seen = useAuth()
  return null
}

describe('AuthProvider', () => {
  let host
  let root
  beforeEach(() => {
    host = document.createElement('div')
    root = createRoot(host)
  })
  afterEach(() => act(() => root.unmount()))

  it('stops loading and reads as signed out when getSession rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    auth.getSession = () => Promise.reject(new Error('Failed to fetch'))
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>))
    await act(async () => {})
    expect(seen.loading).toBe(false)
    expect(seen.isAuthed).toBe(false)
    warn.mockRestore()
  })

  it('stops loading with no session when there is none', async () => {
    auth.getSession = async () => ({ data: { session: null } })
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>))
    await act(async () => {})
    expect(seen.loading).toBe(false)
    expect(seen.isAuthed).toBe(false)
  })
})
