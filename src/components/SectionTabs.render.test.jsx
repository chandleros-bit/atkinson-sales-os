// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { default: SectionTabs } = await import('./SectionTabs')

const TABS = [
  ['/people/borrowers', 'Borrowers'],
  ['/people/activity', 'Activity', /^\/(people\/activity|(mpg|bayway)\/activity)/],
]
let host
async function render(path) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () =>
    createRoot(host).render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<SectionTabs label="People" tabs={TABS} />}>
            <Route path="*" element={<div>page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    ),
  )
}
const lit = () => [...host.querySelectorAll('nav[aria-label="People"] a[aria-current="page"]')].map((a) => a.textContent)
beforeEach(() => (document.body.innerHTML = ''))

describe('SectionTabs', () => {
  it('lights the tab for its own route', async () => {
    await render('/people/borrowers')
    expect(lit()).toEqual(['Borrowers'])
  })
  it('lights a tab whose pattern matches another route', async () => {
    await render('/bayway/activity')
    expect(lit()).toEqual(['Activity'])
  })
})
