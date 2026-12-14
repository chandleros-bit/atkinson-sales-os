import { describe, it, expect } from 'vitest'
import { boardGroups } from './boardGroups'
import { LOAN_FLOW_ORDER } from './pipeline'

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
  it('keeps display order: Lost sits after Processing even when it arrives first', () => {
    const groups = boardGroups([
      col('New Lead'),
      col('Lost', [{ id: 9 }]),
      col('Processing', [{ id: 1 }]),
    ])
    expect(groups.map((g) => g.key)).toEqual(['lead', 'closing', 'other'])
    expect(groups.flatMap((g) => g.columns).map((c) => c.stage)).toEqual(['New Lead', 'Processing', 'Lost'])
  })
  it('tracks the Bayway flow: every stage but Nurture lands in Lead or In process', () => {
    const cols = LOAN_FLOW_ORDER.map((stage) => col(stage))
    const groups = boardGroups(cols)
    const other = groups.find((g) => g.key === 'other')
    const placed = groups.filter((g) => g.key !== 'other').flatMap((g) => g.columns.map((c) => c.stage))
    expect(other?.columns.map((c) => c.stage) ?? []).toEqual(['Nurture / Credit Repair'])
    expect(placed).toEqual(LOAN_FLOW_ORDER.filter((s) => s !== 'Nurture / Credit Repair'))
  })
})
