// The design system is locked in tailwind.config.js: Tailwind's stock font
// sizes and radii aren't generated, so writing one silently does nothing.
// This test turns that into a failure with the file and the fix.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

function sourceFiles(dir) {
  const out = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...sourceFiles(p))
    else if (/\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name)) out.push(p)
  }
  return out
}

const FILES = sourceFiles('src').map((p) => ({ p: p.replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }))
// A class token: preceded by space, quote, backtick, brace, paren or a
// variant colon (sm:), followed by space, quote, backtick, brace or paren.
const token = (body) => new RegExp(`(?<=[\\s"'\`:{(])(${body})(?=[\\s"'\`})])`, 'g')

function offenders(re, skip = () => false) {
  const found = []
  for (const { p, text } of FILES) {
    if (skip(p)) continue
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(re)) found.push(`${p}:${i + 1} ${m[1]}`)
    })
  }
  return found
}

describe('design system', () => {
  it('uses the type scale, not stock or pixel font sizes', () => {
    // micro caption body ui lead title display (tailwind.config.js).
    expect(offenders(token('text-(?:xs|sm|base|lg|[2-9]?xl)|text-\\[\\d+(?:\\.\\d+)?(?:px|rem)\\]'))).toEqual([])
  })

  it('uses the three radii (plus mark and full), not stock ones', () => {
    // rounded-md / -lg / -card; rounded-mark for chart marks; rounded-full.
    const allowed = /^rounded(?:-(?:t|r|b|l|tl|tr|br|bl|s|e|ss|se|ee|es))?-(?:none|mark|md|lg|card|full)$/
    const all = offenders(token('rounded(?:-[a-z0-9]+)*'))
    expect(all.filter((f) => !allowed.test(f.split(' ')[1]))).toEqual([])
  })

  it('takes colours from tokens, not hex in components', () => {
    // The logo is artwork, not UI colour.
    const isLogo = (p) => p.endsWith('src/components/Icon.jsx')
    const hex = /(#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b)/g
    expect(offenders(hex, (p) => !p.endsWith('.jsx') || isLogo(p))).toEqual([])
  })
})
