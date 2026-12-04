import { describe, it, expect } from 'vitest'
import { safeHref, normalizeWebUrl } from './safeUrl'

describe('safeHref', () => {
  it('passes http and https links through', () => {
    expect(safeHref('https://portal.acme.test/login')).toBe('https://portal.acme.test/login')
    expect(safeHref('http://acme.test')).toBe('http://acme.test')
    expect(safeHref('  HTTPS://Acme.test  ')).toBe('HTTPS://Acme.test')
  })

  it('refuses script and other schemes, in any case or with hidden whitespace', () => {
    expect(safeHref('javascript:alert(1)')).toBe(null)
    expect(safeHref('JavaScript:alert(1)')).toBe(null)
    expect(safeHref(' \tjavascript:alert(1)')).toBe(null)
    expect(safeHref('java\nscript:alert(1)')).toBe(null)
    expect(safeHref('data:text/html,<script>alert(1)</script>')).toBe(null)
    expect(safeHref('vbscript:x')).toBe(null)
    expect(safeHref('//evil.test')).toBe(null)
  })

  it('treats empty values as no link', () => {
    expect(safeHref('')).toBe(null)
    expect(safeHref(null)).toBe(null)
    expect(safeHref(undefined)).toBe(null)
  })
})

describe('normalizeWebUrl', () => {
  it('keeps a full http(s) link', () => {
    expect(normalizeWebUrl('https://acme.test')).toEqual({ url: 'https://acme.test' })
  })

  it('adds https:// to a bare domain', () => {
    expect(normalizeWebUrl('portal.acme.test/broker')).toEqual({ url: 'https://portal.acme.test/broker' })
  })

  it('gives null for blank input', () => {
    expect(normalizeWebUrl('   ')).toEqual({ url: null })
  })

  it('rejects anything that is not a web link', () => {
    expect(normalizeWebUrl('javascript:alert(1)').error).toMatch(/https:\/\//)
    expect(normalizeWebUrl('ftp://acme.test').error).toMatch(/https:\/\//)
    expect(normalizeWebUrl('not a url').error).toMatch(/https:\/\//)
  })
})
