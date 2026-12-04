// @vitest-environment jsdom
import { StrictMode } from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Modal from '../components/ui/Modal'
import Toaster, { showToast } from '../components/Toaster'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const motion = (ms) => document.documentElement.style.setProperty('--dur-base', ms)
const ghosts = () => [...document.body.querySelectorAll('.os-leave')]

let mounted = []
afterEach(async () => {
  for (const { root, host } of mounted) {
    await act(async () => root.unmount())
    host.remove()
  }
  mounted = []
  ghosts().forEach((g) => g.remove())
  document.documentElement.style.removeProperty('--dur-base')
  document.body.style.overflow = ''
  vi.useRealTimers()
})

async function mount(ui) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push({ root, host })
  await act(async () => root.render(ui))
  return { host, root }
}

describe('exit animation', () => {
  it('leaves an inert copy of a closed dialog that plays the exit, then goes', async () => {
    vi.useFakeTimers()
    motion('180ms')
    const { root } = await mount(<Modal variant="dialog" label="Edit" onClose={() => {}}><button id="inside">Save</button></Modal>)
    await act(async () => root.render(<div />))

    const [g] = ghosts()
    expect(g).toBeTruthy()
    expect(g.classList.contains('os-leave-overlay')).toBe(true)
    expect(g.getAttribute('data-modal')).toBe('dialog')
    expect(g.getAttribute('aria-hidden')).toBe('true')
    expect(g.hasAttribute('inert')).toBe(true)
    // Not a second dialog for screen readers or tests, and no duplicate ids.
    expect(document.querySelectorAll('[role="dialog"]').length).toBe(0)
    expect(g.querySelector('#inside')).toBeNull()

    await act(async () => vi.advanceTimersByTime(260))
    expect(ghosts()).toEqual([])
  })

  it('does nothing without motion (reduced motion zeroes the durations)', async () => {
    motion('0ms')
    const { root } = await mount(<Modal variant="sheet" label="Edit" onClose={() => {}}>x</Modal>)
    await act(async () => root.render(<div />))
    expect(ghosts()).toEqual([])
  })

  it("doesn't fire on StrictMode's practice unmount", async () => {
    motion('180ms')
    await mount(<StrictMode><Modal variant="dialog" label="Edit" onClose={() => {}}>x</Modal></StrictMode>)
    expect(ghosts()).toEqual([])
    expect(document.querySelectorAll('[role="dialog"]').length).toBe(1)
  })

  it('fades a dismissed toast out where it sat', async () => {
    motion('180ms')
    const { host } = await mount(<Toaster />)
    await act(async () => showToast({ tone: 'error', text: 'Could not save' }))
    await act(async () => host.querySelector('[aria-label="Dismiss"]').click())
    const [g] = ghosts()
    expect(g.classList.contains('os-leave-toast')).toBe(true)
    expect(g.style.position).toBe('fixed')
    expect(g.textContent).toContain('Could not save')
    expect(document.querySelectorAll('[role="alert"]').length).toBe(0)
  })
})
