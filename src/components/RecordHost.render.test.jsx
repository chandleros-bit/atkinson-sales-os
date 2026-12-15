// @vitest-environment jsdom
// RecordHost: openPerson(id) shows the record as a side panel on desktop
// (Esc closes it, unless a dialog in it is busy or a control already used
// the key), goes to /people/:id on a phone, Expand goes to the full page, and
// a ?person=<id> link opens it once.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, useEffect } from 'react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mounts = []
vi.mock('./record/RecordPage', async () => {
  const { default: Modal } = await import('./ui/Modal')
  function Page({ id, layout, onExpand, onClose }) {
    useEffect(() => {
      mounts.push(id)
    }, []) // eslint-disable-line react-hooks/exhaustive-deps
    return (
      <div data-record={id} data-layout={layout}>
        <button type="button" data-expand onClick={onExpand} />
        <button type="button" data-close onClick={onClose} />
        {/* A control that handles Escape itself (the Move menu, a command preview). */}
        <input
          data-own-escape
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.preventDefault()
          }}
        />
        {globalThis.__SAVING && (
          <Modal label="Saving" dismissible={false} onClose={() => {}}>
            saving
          </Modal>
        )}
      </div>
    )
  }
  return { default: Page }
})
const { RecordHost } = await import('./RecordHost')
const { openPerson } = await import('../lib/openPerson')

let host
let path
// Each render unmounts the last one: a host left mounted would still hear openPerson.
let root = null
function Where() {
  path = useLocation().pathname
  return null
}
async function render() {
  if (root) await act(async () => root.unmount())
  document.body.innerHTML = ''
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/pipeline']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <RecordHost />
                <Where />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    ),
  )
}
const esc = (target = document) =>
  act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))

beforeEach(() => {
  globalThis.__SAVING = false
  mounts.length = 0
  window.history.replaceState(null, '', '/')
  window.matchMedia = (q) => ({ matches: !!globalThis.__PHONE && q.includes('max-width'), addEventListener() {}, removeEventListener() {} })
})

describe('RecordHost', () => {
  it('opens the side panel on desktop; Esc closes it', async () => {
    globalThis.__PHONE = false
    await render()
    await act(async () => openPerson('c1'))
    expect(host.querySelector('[data-record="c1"]').getAttribute('data-layout')).toBe('panel')
    expect(host.querySelector('aside[aria-label="Person"]')).not.toBeNull()
    await esc()
    expect(host.querySelector('[data-record]')).toBeNull()
  })
  it('goes full screen on phone', async () => {
    globalThis.__PHONE = true
    await render()
    await act(async () => openPerson('c1'))
    expect(path).toBe('/people/c1')
    expect(host.querySelector('[data-record]')).toBeNull()
  })
  it('Esc leaves the panel open while a dialog in it is mid-save', async () => {
    globalThis.__PHONE = false
    globalThis.__SAVING = true
    await render()
    await act(async () => openPerson('c1'))
    expect(document.querySelector('[role="dialog"][aria-label="Saving"]')).not.toBeNull()
    await esc()
    expect(host.querySelector('[data-record="c1"]')).not.toBeNull()
  })
  it('Esc that a control in the panel already handled does not close it', async () => {
    globalThis.__PHONE = false
    await render()
    await act(async () => openPerson('c1'))
    await esc(host.querySelector('[data-own-escape]'))
    expect(host.querySelector('[data-record="c1"]')).not.toBeNull()
  })
  it('Close closes; Expand goes to /people/:id and closes the panel', async () => {
    globalThis.__PHONE = false
    await render()
    await act(async () => openPerson('c1'))
    await act(async () => host.querySelector('[data-close]').click())
    expect(host.querySelector('[data-record]')).toBeNull()
    await act(async () => openPerson('c1'))
    await act(async () => host.querySelector('[data-expand]').click())
    expect(path).toBe('/people/c1')
    expect(host.querySelector('[data-record]')).toBeNull()
  })
  it('a new person remounts the record (keyed), so nothing carries over', async () => {
    globalThis.__PHONE = false
    await render()
    await act(async () => openPerson('c1'))
    await act(async () => openPerson('c2'))
    expect(host.querySelector('[data-record="c2"]')).not.toBeNull()
    expect(mounts).toEqual(['c1', 'c2'])
  })
  it('a ?person=<id> link opens that person once and leaves the rest of the URL', async () => {
    globalThis.__PHONE = false
    window.history.replaceState(null, '', '/pipeline?person=c7&x=1')
    await render()
    expect(host.querySelector('[data-record="c7"]').getAttribute('data-layout')).toBe('panel')
    expect(window.location.search).toBe('?x=1')
  })
})
