import { describe, it, expect } from 'vitest'
import { demoBuildProblem } from './buildGuard'

const SET = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'key' }

describe('demoBuildProblem', () => {
  it('lets a production build with both variables through', () => {
    expect(demoBuildProblem(SET, { VERCEL_ENV: 'production' })).toBe(null)
  })

  it('stops a production build that would run in demo mode, naming what is missing', () => {
    expect(demoBuildProblem({}, { VERCEL_ENV: 'production' })).toMatch(/VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY/)
    expect(demoBuildProblem({ ...SET, VITE_SUPABASE_ANON_KEY: '  ' }, { VERCEL_ENV: 'production' })).toMatch(/without VITE_SUPABASE_ANON_KEY:/)
  })

  it('leaves previews, CI and local builds alone', () => {
    expect(demoBuildProblem({}, { VERCEL_ENV: 'preview' })).toBe(null)
    expect(demoBuildProblem({}, {})).toBe(null)
  })
})
