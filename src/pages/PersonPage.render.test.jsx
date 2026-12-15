// @vitest-environment jsdom
// /people/:id: the record as a full page on desktop and full screen on a
// phone, keyed by id; Back returns to where it was opened from, or to a
// sensible page when the link was opened directly.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, useEffect } from 'react'
import { MemoryRouter, Routes, Route, Link, useLocation } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mounts = []
vi.mock('../components/record/RecordPage', () => ({
  default: function Page({ id, layout, onClose }) {
    useEffect(() => {
      mounts.push(id)
    }, []) // eslint-disable-line react-hooks/exhaustive-deps
    return (
      <div data-record={id} data-layout={layout}>
        <button type="button" data-back onClick={onClose} />
      </div>
    )
  },
}))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ role: globalThis.__ROLE || 'owner' }) }))
const { default: PersonPage } = await import('./PersonPage')

let host
let path
// Each render unmounts the last one: an old page would keep its router.
let root = null
function Where() {
  path = useLocation().pathname
  return null
}
async function render(entries) {
  if (root) await act(async () => root.unmount())
  document.body.innerHTML = ''
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <Routes>
          <Route path="/people/:id" element={<><PersonPage /><Link to="/people/c2" data-next>next</Link></>} />
          <Route path="*" element={null} />
        </Routes>
        <Where />
      </MemoryRouter>,
    ),
  )
}
const back = () => act(async () => host.querySelector('[data-back]').click())

beforeEach(() => {
  globalThis.__ROLE = 'owner'
  globalThis.__PHONE = false
  mounts.length = 0
  window.matchMedia = (q) => ({ matches: !!globalThis.__PHONE && q.includes('max-width'), addEventListener() {}, removeEventListener() {} })
})

describe('PersonPage', () => {
  it('is the full page on desktop and full screen on a phone', async () => {
    await render(['/people/c1'])
    expect(host.querySelector('[data-record="c1"]').getAttribute('data-layout')).toBe('full')
    globalThis.__PHONE = true
    await render(['/people/c1'])
    expect(host.querySelector('[data-record="c1"]').getAttribute('data-layout')).toBe('phone')
  })
  it('a new id remounts the record (keyed)', async () => {
    await render(['/people/c1'])
    await act(async () => host.querySelector('[data-next]').click())
    expect(host.querySelector('[data-record="c2"]')).not.toBeNull()
    expect(mounts).toEqual(['c1', 'c2'])
  })
  it('Back goes to the page it was opened from', async () => {
    await render(['/pipeline', '/people/c1'])
    await back()
    expect(path).toBe('/pipeline')
  })
  it('Back on a link opened directly goes to People (the owner) or home (the assistant)', async () => {
    await render(['/people/c1'])
    await back()
    expect(path).toBe('/people')
    globalThis.__ROLE = 'assistant'
    await render(['/people/c1'])
    await back()
    expect(path).toBe('/workbench')
  })
})
