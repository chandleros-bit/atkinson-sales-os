// @vitest-environment jsdom
// /people and /contacts open the tab for the book picked last.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let book = 'bay'
vi.mock('../context/BusinessContext', () => ({ useBusiness: () => ({ book }) }))
const { default: PeopleHome } = await import('./PeopleHome')

let host
function Where() {
  return <div data-where>{useLocation().pathname}</div>
}
async function render(path) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () =>
    createRoot(host).render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/people" element={<PeopleHome />} />
          <Route path="/contacts" element={<PeopleHome />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    ),
  )
}
beforeEach(() => (document.body.innerHTML = ''))

describe('PeopleHome', () => {
  it('opens Borrowers when the last book was Bayway', async () => {
    book = 'bay'
    await render('/people')
    expect(host.querySelector('[data-where]').textContent).toBe('/people/borrowers')
  })
  it('opens Merchants from /contacts when the last book was MPG', async () => {
    book = 'mpg'
    await render('/contacts')
    expect(host.querySelector('[data-where]').textContent).toBe('/people/merchants')
  })
})
