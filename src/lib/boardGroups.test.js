import { describe, it, expect } from 'vitest'
import { boardGroups } from './boardGroups'

const col = (stage, cards = []) => ({ stage, cards })

describe('boardGroups', () => {
  it('groups Bayway columns into Lead, In process and Closing with counts and totals', () => {
    const groups = boardGroups([
      col('New Lead', [{ id: 1 }]),
      col('Attempted', [{ id: 2 }, { id: 3 }]),
      col('Application Received', [{ id: 4, amount: 200000 }]),
      col('Processing', [{ id: 5, amount: 384000 }, { id: 6, amount: null }]),
      col('Funded this month'),
    ])
    expect(groups.map((g) => [g.label, g.columns.map((c) => c.stage), g.count, g.amount])).toEqual([
      ['Lead', ['New Lead', 'Attempted'], 3, 0],
      ['In process', ['Application Received'], 1, 200000],
      ['Closing', ['Processing', 'Funded this month'], 2, 384000],
    ])
  })
  it('puts unknown and lost columns in an Other group at the end', () => {
    const groups = boardGroups([col('New Lead'), col('Lost', [{ id: 1 }])])
    expect(groups.at(-1)).toMatchObject({ key: 'other', label: 'Other', count: 1 })
  })
  it('drops empty groups', () => {
    expect(boardGroups([col('New Lead')]).map((g) => g.key)).toEqual(['lead'])
  })
})
