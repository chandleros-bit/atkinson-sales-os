// Lead / In process / Closing headers over the Bayway board (spec 2026-12-10
// pipeline). Pure. A group with no columns is dropped; columns in no group
// (unknown stages, Lost) go to Other, last.
export const BOARD_GROUPS = [
  { key: 'lead', label: 'Lead', stages: ['New Lead', 'Attempted', 'Contacted/Working', 'Application/Estimate Sent'] },
  { key: 'process', label: 'In process', stages: ['Application Received', 'Pre-Approved', 'Disclosed'] },
  { key: 'closing', label: 'Closing', stages: ['Processing', 'Clear to Close', 'Funded this month'] },
]

const summarize = (g, columns) => {
  const cards = columns.flatMap((c) => c.cards)
  const amount = cards.reduce((s, c) => s + (Number.isFinite(c.amount) ? c.amount : 0), 0)
  return { ...g, columns, count: cards.length, amount }
}

export function boardGroups(columns) {
  const placed = new Set()
  const out = []
  for (const g of BOARD_GROUPS) {
    const cols = g.stages.map((s) => columns.find((c) => c.stage === s)).filter(Boolean)
    cols.forEach((c) => placed.add(c))
    if (cols.length) out.push(summarize(g, cols))
  }
  const rest = columns.filter((c) => !placed.has(c))
  if (rest.length) out.push(summarize({ key: 'other', label: 'Other', stages: [] }, rest))
  return out
}
