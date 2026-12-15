// deploy.json is the one list CI deploys from. Every function folder must be
// on it (a new function can't ship without a decision on verify_jwt), every
// entry must be a real folder, and every function the gateway lets through
// must check its caller in code.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const { functions } = JSON.parse(readFileSync(join(here, 'deploy.json'), 'utf8'))
const folders = readdirSync(here).filter((n) => n !== '_shared' && statSync(join(here, n)).isDirectory())

describe('deploy.json', () => {
  it('lists every function folder exactly once', () => {
    expect(Object.keys(functions).sort()).toEqual(folders.sort())
  })

  it('says how each function is called and whether the gateway checks it', () => {
    for (const [name, f] of Object.entries(functions)) {
      expect(typeof f.verifyJwt, name).toBe('boolean')
      expect(f.caller, name).toBeTruthy()
    }
  })

  it('has a caller check in the code of every function the gateway lets through', () => {
    for (const [name, f] of Object.entries(functions)) {
      if (f.verifyJwt) continue
      const src = readFileSync(join(here, name, 'index.ts'), 'utf8')
      expect(/denyUnlessCron|auth\.getUser|FUB_WEBHOOK_SECRET/.test(src), `${name} needs a caller check`).toBe(true)
    }
  })

  it('reports errors from every function', () => {
    for (const name of folders) {
      expect(readFileSync(join(here, name, 'index.ts'), 'utf8'), name).toContain(`serveMonitored('${name}'`)
    }
  })
})

describe('browser-called functions', () => {
  it('answer the CORS preflight (withCors or an OPTIONS branch) when deploy.json says the app calls them', () => {
    const appCalled = Object.entries(functions).filter(([, f]) => /\bapp\b|Run sync now/i.test(f.caller))
    expect(appCalled.map(([n]) => n)).toEqual(expect.arrayContaining(['fub-sync', 'where-it-stands']))
    expect(readFileSync(join(here, 'where-it-stands', 'index.ts'), 'utf8')).toMatch(/withCors\(/)
    for (const [name] of appCalled) {
      const src = readFileSync(join(here, name, 'index.ts'), 'utf8')
      expect(/withCors\(|req\.method === 'OPTIONS'/.test(src), `${name} is called from the browser and must answer the CORS preflight`).toBe(true)
    }
  })
})
