// Pages load on demand: each is its own file, fetched the first time you open
// it, so the first screen doesn't wait for all 28 pages.
//
// The catch: after a deploy the old page files are gone. A tab opened before
// the deploy asks for /assets/Loans-<old>.js and gets a 404. That error means
// "a newer version is live", so reload once to pick it up. If it happens again
// within a minute, it's a real outage: throw and let the error boundary show.
import { lazy } from 'react'

const KEY = 'sales-os:chunk-reload-at'
const WINDOW_MS = 60_000

const CHUNK = /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i

export function isChunkLoadError(err) {
  if (!err) return false
  return err.name === 'ChunkLoadError' || CHUNK.test(String(err.message || err))
}

export function loadWithReload(load, { reload = () => window.location.reload(), now = () => Date.now() } = {}) {
  return load().catch((err) => {
    if (!isChunkLoadError(err)) throw err
    let last = 0
    try {
      last = Number(sessionStorage.getItem(KEY)) || 0
    } catch {
      // storage blocked: fall through and reload once anyway
    }
    if (last && now() - last < WINDOW_MS) throw err
    try {
      sessionStorage.setItem(KEY, String(now()))
    } catch {
      // ignore
    }
    reload()
    // Never settles: the page is going away.
    return new Promise(() => {})
  })
}

export const lazyPage = (load) => lazy(() => loadWithReload(load))
