// @vitest-environment jsdom
// RecordHost: openPerson(id) shows the record as a side panel on desktop
// (Esc closes it, unless a dialog in it is busy or a control already used
// the key), goes to /people/:id on a phone or when the window narrows to one,
// Expand goes to the full page, and a valid ?person=<id> link opens it once.
// Focus moves into the panel and back to what opened it; no trap.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, useEffect, useState } from 'react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const UUID = '0b9a3c2e-1f5d-4a8b-9c7e-2d4f6a8b0c1e'
const mounts = []
vi.mock('../lib/supabase', () => ({
  get isDemoMode() {
    return !!globalThis.__DEMO
  },
  supabase: null,
}))
vi.mock('./record/RecordPage', async () => {
  const { default: Modal } = await import('./ui/Modal')
  function Page({ id, layout, onExpand, onClose, headingId }) {
    useEffect(() => {
      mounts.push(id)
    }, []) // eslint-disable-line react-hooks/exhaustive-deps
    return (
      <div data-record={id} data-layout={layout}>
        <h2 id={headingId}>Name of {id}</h2>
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
const { default: PersonSheet } = await import('./PersonSheet')

let host
let path
// Each render unmounts the last one: a host left mounted would still hear openPerson.
let root = null
function Where() {
  path = useLocation().pathname
  return null
}
// Like SearchPalette: renders the shim for a picked person, and on its close
// puts focus back on the button that opened the palette.
function Picker() {
  const [person, setPerson] = useState(null)
  return (
    <>
      <button type="button" data-opener onClick={() => setPerson('c5')}>
        open
      </button>
      {person && (
        <PersonSheet
          id={person}
          onClose={() => {
            setPerson(null)
            document.querySelector('[data-opener]').focus()
          }}
        />
      )}
    </>
  )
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
                <Picker />
                <button type="button" data-name>
                  a name
                </button>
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
const aside = () => host.querySelector('aside')

// matchMedia that can change: setPhone(true) fires the change listeners.
let media = []
function setPhone(on) {
  globalThis.__PHONE = on
  media.forEach((fn) => fn({ matches: on }))
}

beforeEach(() => {
  globalThis.__SAVING = false
  globalThis.__DEMO = false
  globalThis.__PHONE = false
  mounts.length = 0
  media = []
  window.history.replaceState(null, '', '/')
  window.matchMedia = (q) => ({
    get matches() {
      return !!globalThis.__PHONE && q.includes('max-width')
    },
    addEventListener: (_, fn) => media.push(fn),
    removeEventListener: (_, fn) => {
      media = media.filter((x) => x !== fn)
    },
  })
})

describe('RecordHost', () => {
  it('opens the side panel on desktop; Esc closes it', async () => {
    await render()
    await act(async () => openPerson('c1'))
    expect(host.querySelector('[data-record="c1"]').getAttribute('data-layout')).toBe('panel')
    expect(aside()).not.toBeNull()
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
    globalThis.__SAVING = true
    await render()
    await act(async () => openPerson('c1'))
    expect(document.querySelector('[role="dialog"][aria-label="Saving"]')).not.toBeNull()
    await esc()
    expect(host.querySelector('[data-record="c1"]')).not.toBeNull()
  })
  it('Esc that a control in the panel already handled does not close it', async () => {
    await render()
    await act(async () => openPerson('c1'))
    await esc(host.querySelector('[data-own-escape]'))
    expect(host.querySelector('[data-record="c1"]')).not.toBeNull()
  })
  it('Close closes; Expand goes to /people/:id and closes the panel', async () => {
    await render()
    await act(async () => openPerson('c1'))
    await act(async () => host.querySelector('[data-close]').click())
    expect(host.querySelector('[data-record]')).toBeNull()
    await act(async () => openPerson('c1'))
    await act(async () => host.querySelector('[data-expand]').click())
    expect(path).toBe('/people/c1')
    expect(host.querySelector('[data-record]')).toBeNull()
  })
  it('escapes the id in the path it goes to', async () => {
    globalThis.__PHONE = true
    await render()
    await act(async () => openPerson('a/b?c'))
    expect(path).toBe('/people/a%2Fb%3Fc')
  })
  it('a new person remounts the record (keyed), so nothing carries over', async () => {
    await render()
    await act(async () => openPerson('c1'))
    await act(async () => openPerson('c2'))
    expect(host.querySelector('[data-record="c2"]')).not.toBeNull()
    expect(mounts).toEqual(['c1', 'c2'])
  })
})

describe('RecordHost: a narrowing window', () => {
  it('an open panel becomes the full-screen page when the window drops below 640px', async () => {
    await render()
    await act(async () => openPerson('c1'))
    await act(async () => setPhone(true))
    expect(path).toBe('/people/c1')
    expect(aside()).toBeNull()
  })
  it('with no panel open, narrowing changes nothing', async () => {
    await render()
    await act(async () => setPhone(true))
    expect(path).toBe('/pipeline')
  })
})

describe('RecordHost: focus', () => {
  it('moves focus into the panel, then back to the name that opened it on Esc or Close', async () => {
    await render()
    const name = host.querySelector('[data-name]')
    name.focus()
    await act(async () => openPerson('c1'))
    expect(document.activeElement).toBe(aside())
    await esc()
    expect(document.activeElement).toBe(name)
    await act(async () => openPerson('c1'))
    expect(document.activeElement).toBe(aside())
    await act(async () => host.querySelector('[data-close]').click())
    expect(document.activeElement).toBe(name)
  })
  it('wins over the search palette putting focus back as it closes, and returns there', async () => {
    await render()
    const opener = host.querySelector('[data-opener]')
    opener.focus()
    await act(async () => opener.click())
    expect(host.querySelector('[data-record="c5"]')).not.toBeNull()
    expect(document.activeElement).toBe(aside())
    await esc()
    expect(document.activeElement).toBe(opener)
  })
  it('switching person inside the panel keeps the first opener', async () => {
    await render()
    const name = host.querySelector('[data-name]')
    name.focus()
    await act(async () => openPerson('c1'))
    host.querySelector('[data-own-escape]').focus()
    await act(async () => openPerson('c2'))
    expect(document.activeElement).toBe(aside())
    await esc()
    expect(document.activeElement).toBe(name)
  })
  it('does not restore to an opener that is gone', async () => {
    await render()
    // Outside React's tree, so taking it away doesn't upset the next unmount.
    const name = document.createElement('button')
    document.body.appendChild(name)
    name.focus()
    await act(async () => openPerson('c1'))
    name.remove()
    await esc()
    expect(document.activeElement).toBe(document.body)
  })
  it('is not a trap: Tab is left to the browser', async () => {
    await render()
    await act(async () => openPerson('c1'))
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    await act(async () => aside().dispatchEvent(ev))
    expect(ev.defaultPrevented).toBe(false)
  })
  it('is named by the record heading, with "Person" as the fallback while there is none', async () => {
    await render()
    await act(async () => openPerson('c1'))
    const id = aside().getAttribute('aria-labelledby')
    expect(id).toBeTruthy()
    expect(document.getElementById(id).textContent).toBe('Name of c1')
    expect(aside().getAttribute('aria-label')).toBe('Person')
    expect(aside().getAttribute('tabindex')).toBe('-1')
  })
})

describe('RecordHost: ?person links', () => {
  it('opens a contact id once and leaves the rest of the URL', async () => {
    window.history.replaceState(null, '', `/pipeline?person=${UUID}&x=1`)
    await render()
    expect(host.querySelector(`[data-record="${UUID}"]`).getAttribute('data-layout')).toBe('panel')
    expect(window.location.search).toBe('?x=1')
  })
  it('on a phone goes to the record page', async () => {
    globalThis.__PHONE = true
    window.history.replaceState(null, '', `/workbench?person=${UUID.toUpperCase()}`)
    await render()
    expect(path).toBe(`/people/${UUID.toUpperCase()}`)
  })
  it.each([['../settings'], ['a?b#c'], ['junk'], ['d1']])('strips and ignores %s', async (bad) => {
    window.history.replaceState(null, '', `/pipeline?person=${encodeURIComponent(bad)}&x=1`)
    await render()
    expect(aside()).toBeNull()
    expect(path).toBe('/pipeline')
    expect(window.location.search).toBe('?x=1')
  })
  it('opens a demo id in demo mode only', async () => {
    globalThis.__DEMO = true
    window.history.replaceState(null, '', '/pipeline?person=d1')
    await render()
    expect(host.querySelector('[data-record="d1"]')).not.toBeNull()
    window.history.replaceState(null, '', '/pipeline?person=zz')
    await render()
    expect(aside()).toBeNull()
  })
})
