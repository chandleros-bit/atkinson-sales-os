// Supabase glue for loans. Reads return { data, error } like a bare query so
// pages can treat them the same way.
import { supabase } from './supabase'
import { fetchAllSettled } from './fetchAll'
import { resolveRates, DEFAULT_RATES } from './loans'
import { IMPORT_FIELDS } from './ariveImport'
import { statusKey, stageChanged, milestonesFor, partiesFor, matchPartner } from './ariveMilestones'
import { draftStatusUpdates } from './statusUpdatesData'
import { queueStatusTexts } from './textOutboxData'
import { tagFundedBorrowers, fundedTagWarning } from './fundedTagData'

// Every loans column (supabase/migrations/0052_loans.sql) except `raw`, the
// whole CSV row, which no page reads and which would bloat every load.
// firm_closing_on is the effective closing date: close_override when set,
// else arive_closing_on (kept by a trigger, migration 0079).
export const LOAN_COLUMNS = [
  'id', 'arive_loan_id', 'business_id', 'loan_officer', 'role', 'borrower_name', 'borrower_first',
  'borrower_last', 'borrower_email', 'borrower_phone', 'co_borrower_name', 'co_borrower_email', 'contact_id',
  'amount', 'purpose', 'stage', 'stage_group', 'property_address', 'property_state', 'lender', 'title_company',
  'closed_on', 'funded_on', 'firm_closing_on', 'arive_closing_on', 'close_override', 'lock_expires_on', 'application_on', 'rate', 'loan_type', 'term_months',
  'buyer_agent_name', 'buyer_agent_company', 'buyer_agent_email', 'buyer_agent_phone', 'seller_agent_name',
  'seller_agent_company', 'seller_agent_email', 'seller_agent_phone', 'scenario_auto', 'scenario_override',
  'comp_override', 'first_imported_at', 'last_seen_at', 'updated_at',
].join(', ')

// True when the error says the table itself is missing: Postgres 42P01, or
// PostgREST PGRST205 ("Could not find the table ... in the schema cache").
// fetchAll rethrows with the message only, so the message counts too. A
// missing column ("column x does not exist") is a real bug and is not matched.
export function isMissingTable(error) {
  if (!error) return false
  if (error.code === '42P01' || error.code === 'PGRST205') return true
  const msg = String(error.message || '')
  return /relation .* does not exist/i.test(msg) || /could not find the table/i.test(msg)
}

// { loans, rates, lastImport: { ran_at, records_upserted } | null }
// Before migration 0052 is applied, reads as "nothing imported yet".
export async function fetchLoanBundle() {
  const [loans, settings, last] = await Promise.all([
    fetchAllSettled(() => supabase.from('loans').select(LOAN_COLUMNS).order('id')),
    supabase.from('settings').select('value').eq('key', 'arive').maybeSingle(),
    supabase.from('sync_log').select('ran_at, records_upserted').eq('source', 'arive').eq('status', 'ok')
      .order('ran_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (isMissingTable(loans.error)) return { data: { loans: [], rates: DEFAULT_RATES, lastImport: null }, error: null }
  const error = loans.error || settings.error || last.error
  if (error) return { data: null, error }
  return {
    data: { loans: loans.data || [], rates: resolveRates(settings.data?.value), lastImport: last.data || null },
    error: null,
  }
}

// Just the loans (the Pipeline board's Closing columns), so a failed settings
// or sync_log read can't empty them. Before migration 0052: no loans.
export async function fetchLoans() {
  const res = await fetchAllSettled(() => supabase.from('loans').select(LOAN_COLUMNS).order('id'))
  if (isMissingTable(res.error)) return { data: [], error: null }
  return res.error ? { data: null, error: res.error } : { data: res.data || [], error: null }
}

// Bayway contacts for matching, only needed while importing.
export function fetchBayContacts() {
  return fetchAllSettled(() => supabase.from('contacts').select('id, name, email, phone').eq('business_id', 'bay').order('id'))
}

// Upserts the preview's loans (import-owned columns only) and logs the import.
// -> { error, warning, statusDrafts, statusTexts, fundedTags }. The loans are saved even when only the log insert
// fails, so that comes back as a warning, not an error.
export async function saveImport(preview) {
  const now = new Date().toISOString()
  // Arive's closing date goes to arive_closing_on; the trigger (migration
  // 0079) derives firm_closing_on, so a date set in the OS survives imports.
  const payload = preview.loans.map((l) => ({
    arive_loan_id: l.arive_loan_id,
    ...Object.fromEntries(IMPORT_FIELDS.map((f) => (f === 'firm_closing_on' ? ['arive_closing_on', l[f] ?? null] : [f, l[f] ?? null]))),
    raw: l.raw,
    last_seen_at: now,
    updated_at: now,
  }))
  const { error } = await supabase.from('loans').upsert(payload, { onConflict: 'arive_loan_id' })
  let extrasWarning = null
  let statusDrafts = 0
  let statusTexts = 0
  let fundedTags = null
  if (!error) {
    try {
      extrasWarning = await saveLoanExtras(preview.loans, now)
    } catch (e) {
      extrasWarning = `Loans saved, but milestones and loan parties failed: ${e?.message || e}`
    }
    // New milestones -> status update drafts, held in Drafts for review.
    if (!extrasWarning) {
      try {
        const r = await draftStatusUpdates(new Date(now))
        statusDrafts = r.drafted || 0
      } catch (e) {
        extrasWarning = `Loans saved, but status update drafts failed: ${e?.message || e}`
      }
      // And the borrower's text, waiting in Today (off before migration 0106).
      try {
        const r = await queueStatusTexts(new Date(now))
        statusTexts = r.queued || 0
      } catch (e) {
        extrasWarning = [extrasWarning, `Loans saved, but lining up texts failed: ${e?.message || e}`].filter(Boolean).join(' ')
      }
      // Funded lately -> the FollowUpBoss tag that starts the Just Closed plan.
      try {
        fundedTags = await tagFundedBorrowers(new Date(now))
        extrasWarning = [extrasWarning, fundedTagWarning(fundedTags)].filter(Boolean).join(' ') || null
      } catch (e) {
        extrasWarning = [extrasWarning, `Loans saved, but tagging funded borrowers in FollowUpBoss failed: ${e?.message || e}`].filter(Boolean).join(' ')
      }
    }
  }
  const c = preview.counts
  const message = error
    ? error.message
    : `${c.new} new, ${c.updated} updated, ${c.unchanged} unchanged, ${c.scenario} scenario, ${c.unmatched} unmatched, ${c.missing} not in file`
  const { error: logError } = await supabase.from('sync_log').insert({
    source: 'arive', ran_at: now, records_upserted: error ? 0 : payload.length, status: error ? 'error' : 'ok', message,
  })
  if (error) return { error, warning: null }
  if (logError) return { error: null, warning: `Loans saved, but the import log failed: ${logError.message}`, statusDrafts, statusTexts, fundedTags }
  return { error: null, warning: extrasWarning, statusDrafts, statusTexts, fundedTags }
}

const EXTRAS_OFF = 'Loans saved. Milestones and loan parties start once database update 0095 is applied.'
// A column (42703) or table that isn't there yet: migration 0095 not applied.
const notMigrated = (e) => e?.code === '42703' || isMissingTable(e) || /column .* does not exist/i.test(String(e?.message || ''))
const chunks = (xs, n = 200) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

// Release 1 #3 and #4, after the loans are saved: loans.status_key (with
// status_entered_at when the stage changed), loan_milestones and loan_parties.
// Scenario loans are skipped. Never deletes. -> a warning string or null.
export async function saveLoanExtras(loans, now) {
  const real = loans.filter((l) => !l.is_scenario && l.arive_loan_id)
  if (!real.length) return null
  const idOf = new Map()
  for (const part of chunks(real.map((l) => l.arive_loan_id))) {
    const { data, error } = await supabase.from('loans').select('id, arive_loan_id').in('arive_loan_id', part).limit(part.length)
    if (error) throw error
    for (const r of data || []) idOf.set(String(r.arive_loan_id), r.id)
  }
  const withId = real.filter((l) => idOf.has(String(l.arive_loan_id)))
  if (!withId.length) return null

  // Status: set the key always; the entered-at time only when the stage moved.
  const groups = new Map()
  for (const l of withId) {
    const key = statusKey(l.stage)
    if (!key) continue
    const g = `${key}|${stageChanged(l) ? 'moved' : 'same'}`
    groups.set(g, [...(groups.get(g) ?? []), l.arive_loan_id])
  }
  for (const [g, ids] of groups) {
    const [key, kind] = g.split('|')
    for (const part of chunks(ids)) {
      const q = kind === 'moved'
        ? supabase.from('loans').update({ status_key: key, status_entered_at: now }).in('arive_loan_id', part)
        : supabase.from('loans').update({ status_key: key }).in('arive_loan_id', part).is('status_key', null)
      const { error } = await q
      if (notMigrated(error)) return EXTRAS_OFF
      if (error) throw error
    }
  }

  // Milestones: a report date always wins; an approximate one never
  // replaces a row already there.
  const dated = [], approx = []
  for (const l of withId) {
    for (const m of milestonesFor(l, now)) {
      const row = { loan_id: idOf.get(String(l.arive_loan_id)), ...m, source: 'csv', updated_at: now };
      (m.approximate ? approx : dated).push(row)
    }
  }
  for (const [rows, opts] of [[dated, {}], [approx, { ignoreDuplicates: true }]]) {
    for (const part of chunks(rows)) {
      const { error } = await supabase.from('loan_milestones').upsert(part, { onConflict: 'loan_id,milestone_key', ...opts })
      if (notMigrated(error)) return EXTRAS_OFF
      if (error) throw error
    }
  }

  // Parties: one per loan and role, matched to a partner by email then phone.
  const parties = withId.flatMap((l) => partiesFor(l).map((p) => ({ ...p, loan_id: idOf.get(String(l.arive_loan_id)) })))
  if (parties.length) {
    const partners = await fetchAllSettled(() => supabase.from('partner_profiles').select('id, email, phone').order('id'))
    if (partners.error) throw partners.error
    const rows = parties.map((p) => ({ ...p, partner_id: matchPartner(p, partners.data || []), source: 'csv', updated_at: now }))
    for (const part of chunks(rows)) {
      const { error } = await supabase.from('loan_parties').upsert(part, { onConflict: 'loan_id,role' })
      if (notMigrated(error)) return EXTRAS_OFF
      if (error) throw error
    }
  }
  return null
}

export function saveRates(rates) {
  return supabase.from('settings').upsert({ key: 'arive', value: rates }, { onConflict: 'key' })
}

// patch: { comp_override }, { scenario_override } and/or { close_override }
// ('YYYY-MM-DD', or null to go back to Arive's date).
export function saveLoanPatch(id, patch) {
  return supabase.from('loans').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
}
