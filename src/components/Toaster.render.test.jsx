// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Toaster, { showToast } from './Toaster'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host, root
beforeEach(async () => {
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root.render(<Toaster />))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const toasts = () => [...host.querySelectorAll('[data-toast]')]

describe('Toaster', () => {
  it('announces errors as alerts and successes as status', async () => {
    await act(async () => showToast({ tone: 'error', text: "Couldn't save" }))
    await act(async () => showToast({ tone: 'ok', text: 'Saved' }))
    expect(toasts().map((t) => t.getAttribute('role'))).toEqual(['alert', 'status'])
  })

  it('keeps an error on screen when a success follows it', async () => {
    await act(async () => showToast({ tone: 'error', text: "Couldn't save" }))
    await act(async () => showToast({ tone: 'ok', text: 'Saved' }))
    await act(async () => vi.advanceTimersByTime(4000))
    expect(toasts().map((t) => t.textContent)).toEqual(["Couldn't save✕"])
  })

  it('drops the oldest success first when more than three pile up', async () => {
    await act(async () => showToast({ tone: 'ok', text: 'a' }))
    await act(async () => showToast({ tone: 'error', text: 'b' }))
    await act(async () => showToast({ tone: 'ok', text: 'c' }))
    await act(async () => showToast({ tone: 'ok', text: 'd' }))
    expect(toasts().map((t) => t.textContent.replace('✕', ''))).toEqual(['b', 'c', 'd'])
  })

  it('does not restart a success timer when another toast arrives', async () => {
    await act(async () => showToast({ tone: 'ok', text: 'first' }))
    await act(async () => vi.advanceTimersByTime(2000))
    await act(async () => showToast({ tone: 'ok', text: 'second' }))
    await act(async () => vi.advanceTimersByTime(1500))
    expect(toasts().map((t) => t.textContent)).toEqual(['second'])
  })
})
