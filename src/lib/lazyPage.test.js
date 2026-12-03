// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { isChunkLoadError, loadWithReload } from './lazyPage'

describe('isChunkLoadError', () => {
  it('recognises the browsers’ "page file is gone" errors', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Loans-abc.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true)
  })

  it('leaves real bugs alone', () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of null (reading 'id')"))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })
})

describe('loadWithReload', () => {
  let reload
  beforeEach(() => {
    sessionStorage.clear()
    reload = vi.fn()
  })

  it('passes a good load straight through', async () => {
    const mod = { default: () => null }
    await expect(loadWithReload(async () => mod, { reload })).resolves.toBe(mod)
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads once when a page file is gone after a deploy', async () => {
    const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'))
    const pending = loadWithReload(gone, { reload, now: () => 1000 })
    await Promise.resolve()
    await Promise.resolve()
    expect(reload).toHaveBeenCalledTimes(1)
    // It never settles: the page is reloading.
    let settled = false
    pending.then(() => (settled = true), () => (settled = true))
    await Promise.resolve()
    expect(settled).toBe(false)
  })

  it('throws instead of looping when it already reloaded a moment ago', async () => {
    const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'))
    loadWithReload(gone, { reload, now: () => 1000 })
    await Promise.resolve()
    await Promise.resolve()
    await expect(loadWithReload(gone, { reload, now: () => 5000 })).rejects.toThrow(/dynamically imported/)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('rethrows other errors without reloading', async () => {
    await expect(loadWithReload(() => Promise.reject(new Error('boom')), { reload })).rejects.toThrow('boom')
    expect(reload).not.toHaveBeenCalled()
  })
})
