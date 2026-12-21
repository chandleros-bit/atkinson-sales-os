// Loads and writes for loan status updates (statusUpdates.js). Runs in the
// browser right after an ARIVE import saves its milestones (loansData.js),
// the only place milestones come from today. Owner-only tables (RLS).
// Off when settings.updog_m6_status_updates = false.
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'
import { BOT, HOLD_DAYS, buildStatusUpdates, expiredBefore } from './statusUpdates'

const chunks = (xs, n = 200) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

async function flagOn() {
  const { data } = await supabase.from('settings').select('value').eq('key', 'updog_m6_status_updates').maybeSingle()
  return data?.value !== false
}

async function inIds(table, cols, col, ids) {
  const out = []
  for (const part of chunks(ids)) {
    const { data, error } = await fetchAllSettled(() => supabase.from(table).select(cols).in(col, part).order('id'))
    if (error) throw error
    out.push(...(data || []))
  }
  return out
}

// Milestones reached in the last 7 days -> held drafts. -> { drafted, skipped } or { off }.
export async function draftStatusUpdates(now = new Date()) {
  if (isDemoMode) return { drafted: 0 }
  if (!(await flagOn())) return { off: true, drafted: 0 }
  const since = new Date(now.getTime() - HOLD_DAYS * 86_400_000).toISOString()
  const ms = await fetchAllSettled(() => supabase.from('loan_milestones')
    .select('id, loan_id, milestone_key, reached_at').gte('reached_at', since).order('id'))
  if (ms.error) throw ms.error
  const milestones = ms.data || []
  if (!milestones.length) return { drafted: 0 }
  const loanIds = [...new Set(milestones.map((m) => m.loan_id))]
  const loans = await inIds('loans',
    'id, business_id, contact_id, borrower_name, borrower_first, borrower_email, co_borrower_name, co_borrower_email, buyer_agent_name, buyer_agent_email, property_address, scenario_auto, scenario_override',
    'id', loanIds)
  const parties = await inIds('loan_parties', 'id, loan_id, role, name, email, contact_id', 'loan_id', loanIds)
  const contactIds = [...new Set(loans.map((l) => l.contact_id).filter(Boolean))]
  const contacts = contactIds.length ? await inIds('contacts', 'id, name, email', 'id', contactIds) : []
  const ex = await fetchAllSettled(() => supabase.from('bot_drafts').select('id, meta').eq('bot', BOT).gte('created_at', new Date(now.getTime() - 120 * 86_400_000).toISOString()).order('id'))
  if (ex.error) throw ex.error
  const { rows, skipped } = buildStatusUpdates({ milestones, loans, parties, contacts, existing: ex.data || [] })
  for (const part of chunks(rows)) {
    const { error } = await supabase.from('bot_drafts').insert(part)
    if (error) throw error
  }
  return { drafted: rows.length, skipped }
}

// Status updates still waiting after 7 days are dropped (skipped).
export async function expireStatusUpdates(now = Date.now()) {
  if (isDemoMode) return
  const at = new Date(now).toISOString()
  await supabase.from('bot_drafts')
    .update({ status: 'skipped', reason_note: 'Dropped: not sent within 7 days', decided_at: at, updated_at: at })
    .eq('bot', BOT).eq('status', 'waiting').lt('created_at', expiredBefore(now))
}
