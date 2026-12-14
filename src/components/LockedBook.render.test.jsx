// @vitest-environment jsdom
// The chip that stands in for the business switch on one-book pages.
import { describe, it, expect, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { default: LockedBook } = await import('./LockedBook')

let host
async function render(ui) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(ui))
}
beforeEach(() => (document.body.innerHTML = ''))

describe('LockedBook', () => {
  it('names Bayway in Bayway ink with a lock and a tooltip', async () => {
    await render(<LockedBook book="bay" />)
    const chip = host.querySelector('[data-locked-book="bay"]')
    expect(chip.textContent).toContain('Bayway')
    expect(chip.getAttribute('title')).toBe('This page is Bayway only.')
    expect(chip.getAttribute('style')).toContain('var(--bay-ink)')
    expect(chip.querySelector('svg')).not.toBeNull()
  })
  it('names MPG in MPG ink', async () => {
    await render(<LockedBook book="mpg" />)
    const chip = host.querySelector('[data-locked-book="mpg"]')
    expect(chip.textContent).toContain('MPG')
    expect(chip.getAttribute('style')).toContain('var(--mpg-ink)')
  })
  it('reads its full sentence to screen readers', async () => {
    await render(<LockedBook book="bay" />)
    expect(host.querySelector('[data-locked-book]').textContent).toBe('This page is Bayway only')
    await render(<LockedBook book="mpg" />)
    expect(host.querySelector('[data-locked-book]').textContent).toBe('This page is MPG only')
  })
  it('renders nothing without a book', async () => {
    await render(<LockedBook book={null} />)
    expect(host.innerHTML).toBe('')
  })
})
