import { describe, it, expect, vi } from 'vitest'
import { timesPwned, pwnedMessage } from './pwnedPassword'

// SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
const PREFIX = '5BAA6'
const SUFFIX = '1E4C9B93F3F0682250B6CF8331B7EE68FD8'

const reply = (body, ok = true) => vi.fn(async () => ({ ok, text: async () => body }))

describe('timesPwned', () => {
  it('sends only the first five hash characters, with padding', async () => {
    const fetchImpl = reply('')
    await timesPwned('password', { fetchImpl })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${PREFIX}`)
    expect(url).not.toContain(SUFFIX)
    expect(init.headers['Add-Padding']).toBe('true')
  })

  it('returns the breach count when the suffix is listed', async () => {
    const fetchImpl = reply(`0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n${SUFFIX}:9659365\r\nFFFFF00000000000000000000000000000:0`)
    expect(await timesPwned('password', { fetchImpl })).toBe(9659365)
  })

  it('returns 0 when the suffix is absent, or only a padding decoy', async () => {
    expect(await timesPwned('password', { fetchImpl: reply('0018A45C4D1DEF81644B54AB7F969B88D65:3') })).toBe(0)
    expect(await timesPwned('password', { fetchImpl: reply(`${SUFFIX}:0`) })).toBe(0)
  })

  it('fails open: null on an error status, a network error or a timeout', async () => {
    expect(await timesPwned('password', { fetchImpl: reply('', false) })).toBe(null)
    expect(await timesPwned('password', { fetchImpl: vi.fn(async () => { throw new TypeError('Failed to fetch') }) })).toBe(null)
    const hang = vi.fn((_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))))
    expect(await timesPwned('password', { fetchImpl: hang, timeoutMs: 10 })).toBe(null)
  })

  it('skips an empty password', async () => {
    const fetchImpl = reply('')
    expect(await timesPwned('', { fetchImpl })).toBe(null)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('pwnedMessage', () => {
  it('names the count, or nothing when clean or unknown', () => {
    expect(pwnedMessage(9659365)).toMatch(/9,659,365 known data breaches/)
    expect(pwnedMessage(1)).toMatch(/1 known data breach,/)
    expect(pwnedMessage(0)).toBe(null)
    expect(pwnedMessage(null)).toBe(null)
  })
})
