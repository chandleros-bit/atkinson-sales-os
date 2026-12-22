// After an ARIVE import: newly funded borrowers get the "CA Just Closed" tag in
// FollowUpBoss, which starts the LO's Just Closed plan there (a FUB
// automation). FUB can't see ARIVE, so this is the one step it needs from us.
// Off when settings.updog_m7_funded_tag = false.
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'
import { isScenario } from './loans'
import { invokeCrmAction } from './writeback'
import { buildActionRequest, summarizeResult } from './crmActions'
import { loadStops } from './textStops'
import { JUST_CLOSED_TAG } from '../../supabase/functions/_shared/plan-tags.ts'

// Older closings never start the plan.
export const FUNDED_DAYS = 14
const DAY = 86_400_000

// Who to tag. loans: funded lately; contacts: [{ id, phone, source_crm }];
// done: contact ids tagged from here already, so a tag taken off in FUB stays
// off. The plan can text by itself, so the STOP list is left out.
// -> { ids, unmatched, stopped }
export function whoToTag({ loans, contacts, done, stopped }) {
  const byId = new Map(contacts.map((c) => [c.id, c]))
  const ids = new Set()
  const stops = new Set()
  let unmatched = 0
  for (const l of loans) {
    if ((l.business_id && l.business_id !== 'bay') || isScenario(l)) continue
    const c = byId.get(l.contact_id)
    if (!c || c.source_crm !== 'fub') { unmatched++; continue }
    if (done.has(c.id)) continue
    if (stopped(c.phone, c.id)) stops.add(c.id)
    else ids.add(c.id)
  }
  return { ids: [...ids], unmatched, stopped: stops.size }
}

const must = ({ data, error }) => {
  if (error) throw error
  return data || []
}
const chunks = (xs, n = 200) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))
async function inIds(table, cols, col, ids) {
  const out = []
  for (const part of chunks([...new Set(ids.filter(Boolean))])) {
    out.push(...must(await fetchAllSettled(() => supabase.from(table).select(cols).in(col, part).order('id'))))
  }
  return out
}

// -> { tagged, failed, error, unmatched, stopped }. A failed tag is tried again
// by the next import inside the 14 days.
export async function tagFundedBorrowers(now = new Date()) {
  const none = { tagged: 0, failed: 0, error: null, unmatched: 0, stopped: 0 }
  if (isDemoMode) return none
  const { data: flag, error: flagError } = await supabase.from('settings').select('value').eq('key', 'updog_m7_funded_tag').maybeSingle()
  if (flagError) throw flagError
  if (flag?.value === false) return none
  const since = new Date(now.getTime() - FUNDED_DAYS * DAY).toISOString()
  const funded = must(await fetchAllSettled(() => supabase.from('loan_milestones')
    .select('id, loan_id').eq('milestone_key', 'funded').gte('reached_at', since).order('id')))
  if (!funded.length) return none
  const loans = await inIds('loans', 'id, business_id, contact_id, scenario_auto, scenario_override', 'id', funded.map((m) => m.loan_id))
  const contactIds = loans.map((l) => l.contact_id)
  // The STOP list must be readable: this throws rather than guess.
  const [contacts, past, stops] = await Promise.all([
    inIds('contacts', 'id, phone, source_crm', 'id', contactIds),
    inIds('crm_actions', 'id, contact_id, action, status, request', 'contact_id', contactIds),
    loadStops(),
  ])
  const done = new Set(past
    .filter((a) => a.action === 'add_tag' && a.status === 'ok' && a.request?.payload?.tag === JUST_CLOSED_TAG)
    .map((a) => a.contact_id))
  const { ids, unmatched, stopped } = whoToTag({ loans, contacts, done, stopped: stops.stopped })
  const out = { ...none, unmatched, stopped }
  for (const contactId of ids) {
    const res = await invokeCrmAction(buildActionRequest({ action: 'add_tag', contactId, tag: JUST_CLOSED_TAG }))
    const s = summarizeResult(res, 'bay')
    if (s.tone === 'ok') {
      // Someone who had the tag already isn't news.
      if (!res.results?.[0]?.existing) out.tagged++
    }
    else {
      out.failed++
      out.error ||= s.text
    }
  }
  return out
}

const people = (n) => `${n} ${n === 1 ? 'borrower' : 'borrowers'}`

// What to say after the import, or null when there is nothing to say.
export function fundedTagNote({ tagged = 0, unmatched = 0, stopped = 0 } = {}) {
  const parts = []
  if (tagged) parts.push(`${people(tagged)} tagged ${JUST_CLOSED_TAG} in FollowUpBoss`)
  if (stopped) parts.push(`${people(stopped)} on the STOP list not tagged`)
  if (unmatched) parts.push(`${unmatched} funded ${unmatched === 1 ? 'loan has' : 'loans have'} no FollowUpBoss contact, so no tag`)
  return parts.length ? parts.join('. ') : null
}
export const fundedTagWarning = ({ failed = 0, error = null } = {}) => (failed
  ? `Loans saved, but the ${JUST_CLOSED_TAG} tag failed for ${people(failed)}: ${error} The next import tries again.`
  : null)
