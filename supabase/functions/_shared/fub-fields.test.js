import { describe, it, expect } from 'vitest'
import { PEOPLE_FIELDS } from './fub.ts'

describe('FUB people fields', () => {
  it('asks FUB for custom fields on people', () => {
    expect(PEOPLE_FIELDS).toBe('allFields')
  })
})
