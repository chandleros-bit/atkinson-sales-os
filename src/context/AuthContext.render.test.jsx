// @vitest-environment jsdom
// Sign-in state never sticks on "Loading…": when the stored session can't be
// read (storage blocked, network down), the app treats it as signed out.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const auth = { getSession: null, row: null, ownerName: null, rpcCalls: 0 }
vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    auth: {
      getSession: () => auth.getSession(),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: auth.row, error: null }) }) }) }),
    rpc: async (name) => {
      auth.rpcCalls++
      return name === 'owner_name' ? { data: auth.ownerName, error: null } : { data: null, error: new Error('no such rpc') }
    },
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

  it("gives the assistant the owner's name from owner_name()", async () => {
    auth.getSession = async () => ({ data: { session: { user: { id: 'u2' } } } })
    auth.row = { role: 'assistant', books: ['bay'], name: 'Shelby Atkinson' }
    auth.ownerName = 'Dana Reyes'
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>))
    await act(async () => {})
    expect(seen.userName).toBe('Shelby Atkinson')
    expect(seen.ownerName).toBe('Dana Reyes')
    expect(seen.ownerFirst).toBe('Dana')
  })

  it('uses its own name for the owner, without asking', async () => {
    auth.getSession = async () => ({ data: { session: { user: { id: 'u1' } } } })
    auth.row = { role: 'owner', books: ['bay', 'mpg'], name: 'Dana Reyes' }
    auth.rpcCalls = 0
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>))
    await act(async () => {})
    expect(seen.ownerFirst).toBe('Dana')
    expect(auth.rpcCalls).toBe(0)
  })

  it('stops loading with no session when there is none', async () => {
    auth.getSession = async () => ({ data: { session: null } })
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>))
    await act(async () => {})
    expect(seen.loading).toBe(false)
    expect(seen.isAuthed).toBe(false)
  })
})
