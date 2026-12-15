// What quiet-publish writes to FUB (spec 2026-12-10 Duet, section 1). Pure.
// Only the CA Quiet tag and the CA Quiet Info field are ever touched; every
// other tag is sent back exactly as FUB had it (PUT /people replaces tags).
export const QUIET_TAG = 'CA Quiet'
export const INFO_LABEL = 'CA Quiet Info'

export const infoLine = (q) => `${q.stage} · ${q.daysSinceTouch}d without a touch · limit ${q.limit}`

export function fieldNameFor(customFields, label) {
  const f = (customFields || []).find((x) => String(x.label || '').trim().toLowerCase() === label.toLowerCase())
  if (!f?.name) throw new Error(`Create the FUB custom field "${label}" first`)
  return f.name
}

const isQuietTag = (t) => String(t).trim().toLowerCase() === QUIET_TAG.toLowerCase()

// A tag list with CA Quiet on or off; every other tag kept as it was.
export function retagQuiet(tags, on) {
  const list = Array.isArray(tags) ? tags : []
  if (on) return list.some(isQuietTag) ? list : [...list, QUIET_TAG]
  return list.filter((t) => !isQuietTag(t))
}

// quiet: quietDeals() for Bayway; contacts: { id, external_id, tags } for
// every Bayway contact. -> [{ externalId, quiet, body }] PUTs, quiet ones first.
export function publishPlan({ quiet, contacts, field }) {
  const byId = new Map(contacts.map((c) => [c.id, c]))
  const quietIds = new Set(quiet.map((q) => q.contactId))
  const out = []
  for (const q of quiet) {
    const c = byId.get(q.contactId)
    if (!c?.external_id) continue
    const tags = c.tags || []
    out.push({ externalId: c.external_id, quiet: true, body: { tags: retagQuiet(tags, true), [field]: infoLine(q) } })
  }
  for (const c of contacts) {
    if (quietIds.has(c.id) || !c.external_id || !(c.tags || []).some(isQuietTag)) continue
    out.push({ externalId: c.external_id, quiet: false, body: { tags: retagQuiet(c.tags, false), [field]: '' } })
  }
  return out
}

const LOAN_STAGE = { processing: 'Processing', closing: 'Clear to Close' }
export function withLoanStages(rows, loans) {
  const byContact = new Map()
  for (const l of loans || []) if (l.contact_id && LOAN_STAGE[l.stage_group]) byContact.set(l.contact_id, LOAN_STAGE[l.stage_group])
  return rows.map((r) => (byContact.has(r.id) ? { ...r, stage: byContact.get(r.id) } : r))
}
