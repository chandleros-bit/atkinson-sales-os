// The record page's stage track (spec 2026-12-10 record page, "Stage track"):
// Lead / In process / Closing, the same groups as the board headers. An
// Arive loan past the prospect stages sets the Bayway stage. Pure.
import { BOARD_GROUPS } from './boardGroups'

const MPG_GROUPS = [
  { key: 'lead', label: 'Lead', stages: ['Not Contacted', 'Initial Lead Follow Up'] },
  { key: 'process', label: 'In process', stages: ['Open', 'Submitted'] },
  { key: 'closing', label: 'Closing', stages: ['Approved'] },
]

function currentStage(biz, stage, loan) {
  if (biz !== 'bay' || !loan) return stage
  if (loan.funded_on || loan.stage_group === 'funded') return 'Funded this month'
  if (loan.stage_group === 'closing') return 'Clear to Close'
  if (loan.stage_group === 'processing') return 'Processing'
  return stage
}

export function stageTrack(biz, stage, loan) {
  const groups = biz === 'mpg' ? MPG_GROUPS : biz === 'bay' ? BOARD_GROUPS : []
  const current = currentStage(biz, stage, loan)
  const flat = groups.flatMap((g) => g.stages)
  const at = flat.indexOf(current)
  const state = (s) => (at === -1 ? 'upcoming' : flat.indexOf(s) < at ? 'passed' : s === current ? 'current' : 'upcoming')
  const offTrack = at === -1
  const segLabel = current === 'Funded this month' ? 'Funded' : current
  return {
    current,
    currentLabel: current == null ? '' : segLabel,
    offTrack,
    offTrackStage: offTrack && current ? current : null,
    groups: groups.map((g) => ({
      key: g.key,
      label: g.label,
      segments: g.stages.map((s) => ({ stage: s, label: s === 'Funded this month' ? 'Funded' : s, state: state(s) })),
    })),
  }
}
