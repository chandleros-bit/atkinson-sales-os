// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { Loading, PageSkeleton, SkeletonRows, SkeletonTable, SkeletonTiles } from './Skeleton'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let mounted = []
afterEach(async () => {
  for (const { root, host } of mounted) {
    await act(async () => root.unmount())
    host.remove()
  }
  mounted = []
})

async function render(ui) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push({ root, host })
  await act(async () => root.render(ui))
  return host
}

describe('Skeleton', () => {
  it('announces one label and hides the grey shapes from screen readers', async () => {
    const host = await render(
      <Loading label="Loading tasks">
        <SkeletonRows rows={4} />
      </Loading>,
    )
    const status = host.querySelector('[role="status"]')
    expect(status.getAttribute('aria-busy')).toBe('true')
    expect(status.textContent).toBe('Loading tasks…')
    expect(status.querySelector('[aria-hidden="true"] [data-skeleton="rows"]')).not.toBe(null)
  })

  it('draws the asked-for number of rows, tiles and table rows', async () => {
    const host = await render(
      <>
        <SkeletonRows rows={6} />
        <SkeletonTiles count={4} />
        <SkeletonTable rows={3} cols={5} />
      </>,
    )
    expect(host.querySelector('[data-skeleton="rows"]').children).toHaveLength(6)
    expect(host.querySelector('[data-skeleton="tiles"]').children).toHaveLength(4)
    // Header row plus three body rows, five cells each.
    const table = host.querySelector('[data-skeleton="table"]')
    expect(table.children).toHaveLength(4)
    expect(table.children[1].children).toHaveLength(5)
    expect(host.querySelectorAll('.os-bone').length).toBeGreaterThan(20)
  })

  it('stands in for a page whose code is still downloading', async () => {
    const host = await render(<PageSkeleton />)
    expect(host.querySelector('[role="status"]').textContent).toBe('Loading page…')
  })
})
