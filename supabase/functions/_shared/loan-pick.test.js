import { describe, it, expect } from 'vitest'
import { pickLoan, LOAN_PICK_COLUMNS } from './loan-pick.ts'

describe('pickLoan (shared by the record page and where-it-stands)', () => {
  it('skips scenarios and assisted loans', () => {
    const loans = [
      { id: 'a', contact_id: 'c1', scenario_auto: true, stage_group: 'processing', updated_at: '2026-12-10' },
      { id: 'b', contact_id: 'c1', role: 'assisted', stage_group: 'processing', updated_at: '2026-12-11' },
      { id: 'c', contact_id: 'c1', role: 'primary', stage_group: 'closed', updated_at: '2026-12-01' },
    ]
    expect(pickLoan(loans, 'c1').id).toBe('c')
  })
  it('a manual scenario override wins over the auto flag', () => {
    expect(pickLoan([{ id: 'a', contact_id: 'c1', scenario_auto: true, scenario_override: false }], 'c1').id).toBe('a')
    expect(pickLoan([{ id: 'a', contact_id: 'c1', scenario_override: true }], 'c1')).toBeNull()
  })
  it('prefers an open loan over a newer closed one, then newest, then id', () => {
    const loans = [
      { id: 'x', contact_id: 'c1', stage_group: 'closed', updated_at: '2026-12-12' },
      { id: 'y', contact_id: 'c1', stage_group: 'closing', updated_at: '2026-12-01' },
      { id: 'z', contact_id: 'c1', stage_group: 'prospect', updated_at: '2026-12-01' },
    ]
    expect(pickLoan(loans, 'c1').id).toBe('z')
  })
  it('ignores other contacts and handles empty input', () => {
    expect(pickLoan([{ id: 'a', contact_id: 'c2' }], 'c1')).toBeNull()
    expect(pickLoan(null, 'c1')).toBeNull()
  })
  it('names the columns a reader must select', () => {
    for (const col of ['id', 'contact_id', 'role', 'stage_group', 'scenario_auto', 'scenario_override', 'updated_at']) expect(LOAN_PICK_COLUMNS).toContain(col)
  })
})
