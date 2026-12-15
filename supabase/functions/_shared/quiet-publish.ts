// What quiet-publish writes to FUB (spec 2026-12-10 Duet, section 1). Pure.
// Only the CA Quiet tag and the CA Quiet Info field are ever touched; every
// other tag is sent back exactly as FUB had it (PUT /people replaces tags).
export const QUIET_TAG = 'CA Quiet'
export const INFO_LABEL = 'CA Quiet Info'

export const infoLine = (q) => `${q.stage} · ${q.daysSinceTouch}d without a touch · limit ${q.limit}`

export function fieldNameFor(customFields, label) {
  const f = (customFields || []).find((x) => String(x.label || '').trim().toLowerCase() === label.toLowerCase())
  if (!f?.name) throw new Error(`Create the FUB custom field "${label}" first`)
  // The name goes into a PostgREST select string, so it must be a plain word.
  if (!/^\w+$/.test(String(f.name))) throw new Error(`FUB field name "${f.name}" is not a plain identifier`)
  return f.name
}

const isQuietTag = (t) => String(t).trim().toLowerCase() === QUIET_TAG.toLowerCase()

// A tag list with CA Quiet on or off; every other tag kept as it was.
export function retagQuiet(tags, on) {
  const list = Array.isArray(tags) ? tags : []
  if (on) return list.some(isQuietTag) ? [...list] : [...list, QUIET_TAG]
  return list.filter((t) => !isQuietTag(t))
}

// quiet: quietDeals() for Bayway; contacts: { id, external_id, tags, info? }
// for every Bayway contact (info = the synced CA Quiet Info value).
// -> [{ externalId, quiet, body }] PUTs, quiet ones first. A quiet contact
// already tagged with the same info line, and an untagged contact, need no PUT.
export function publishPlan({ quiet, contacts, field }) {
  const byId = new Map(contacts.map((c) => [c.id, c]))
  // One entry per contact, the one furthest over its limit.
  const best = new Map()
  for (const q of quiet) {
    const prev = best.get(q.contactId)
    if (!prev || (q.over ?? 0) > (prev.over ?? 0)) best.set(q.contactId, q)
  }
  const out = []
  for (const q of best.values()) {
    const c = byId.get(q.contactId)
    if (!c?.external_id) continue
    const tags = c.tags || []
    const line = infoLine(q)
    if (tags.some(isQuietTag) && c.info === line) continue
    out.push({ externalId: c.external_id, quiet: true, body: { tags: retagQuiet(tags, true), [field]: line } })
  }
  for (const c of contacts) {
    if (best.has(c.id) || !c.external_id || !(c.tags || []).some(isQuietTag)) continue
    out.push({ externalId: c.external_id, quiet: false, body: { tags: retagQuiet(c.tags, false), [field]: '' } })
  }
  return out
}

// Refuses a plan that would wipe the tag: too many removals relative to who
// is tagged now (a bad fetch or rule change), unless the owner forces it.
export const MAX_REMOVALS = 25
export function guardPlan({ plan, contacts, force = false }) {
  if (force) return
  const removals = plan.filter((p) => !p.quiet).length
  const tagged = contacts.filter((c) => (c.tags || []).some(isQuietTag)).length
  if (removals > MAX_REMOVALS && removals > tagged / 2) {
    throw new Error(`Refusing to untag ${removals} of ${tagged} CA Quiet contacts; check the data, or run with ?force=1 as the owner`)
  }
}

const LOAN_STAGE = { processing: 'Processing', closing: 'Clear to Close' }
export function withLoanStages(rows, loans) {
  const byContact = new Map()
  for (const l of loans || []) if (l.contact_id && LOAN_STAGE[l.stage_group]) byContact.set(l.contact_id, LOAN_STAGE[l.stage_group])
  return rows.map((r) => (byContact.has(r.id) ? { ...r, stage: byContact.get(r.id) } : r))
}
