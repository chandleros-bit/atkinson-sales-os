// Loads and writes for the text outbox (textOutbox.js has the rules).
// Owner-only table (RLS). Off when settings.updog_m6_texts = false.
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'
import { isMissingTable } from './loansData'
import { fetchDncSet } from './dialerData'
import { invokeCrmAction } from './writeback'
import { buildActionRequest, summarizeResult } from './crmActions'
import { loadStops } from './textStops'
import { buildStatusTexts, recentSince, resolveTexting, textPhone } from './textOutbox'

const must = ({ data, error, count }) => {
  if (error) throw error
  return { data: data || [], count: count ?? 0 }
}
const chunks = (xs, n = 200) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))
async function inIds(table, cols, col, ids) {
  const out = []
  for (const part of chunks([...new Set(ids.filter(Boolean))])) {
    out.push(...must(await fetchAllSettled(() => supabase.from(table).select(cols).in(col, part).order('id'))).data)
  }
  return out
}

export async function loadTexting() {
  if (isDemoMode) return resolveTexting(null)
  const { data, error } = await supabase.from('settings').select('value').eq('key', 'texting').maybeSingle()
  if (error) throw error
  return resolveTexting(data?.value)
}
export async function saveTexting(value) {
  if (isDemoMode) throw new Error('Demo mode keeps nothing')
  must(await supabase.from('settings').upsert({ key: 'texting', value: resolveTexting(value) }, { onConflict: 'key' }))
}

// Today's rows. Texts past 3 days expire first. Anyone on the STOP list is
// left out, and if that list can't be read this fails rather than guess.
// -> { waiting, expired (how many ran out today) }
export async function loadTexts(now = new Date()) {
  const none = { waiting: [], expired: 0 }
  if (isDemoMode) return none
  const at = now.toISOString()
  const old = await supabase.from('text_outbox').update({ status: 'expired' }).eq('status', 'waiting').lt('expires_at', at)
  if (isMissingTable(old.error)) return none
  if (old.error) throw old.error
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const [rows, gone, stops] = await Promise.all([
    supabase.from('text_outbox').select('id, business_id, contact_id, to_phone_e164, body, label, opened_at, expires_at, created_at, contacts(name)').eq('status', 'waiting').order('created_at').limit(200),
    supabase.from('text_outbox').select('id').eq('status', 'expired').gte('expires_at', today.toISOString()).limit(200),
    loadStops(),
  ])
  return { waiting: must(rows).data.filter((t) => t.contact_id && !stops.stopped(t.to_phone_e164, t.contact_id)), expired: must(gone).data.length }
}

// Milestones reached in the last 3 days -> borrower texts, after an ARIVE
// import (loansData.js). -> { queued, skipped } or { queued: 0, off }
export async function queueStatusTexts(now = new Date()) {
  if (isDemoMode) return { queued: 0 }
  const { data: flag, error: flagError } = await supabase.from('settings').select('value').eq('key', 'updog_m6_texts').maybeSingle()
  if (flagError) throw flagError
  if (flag?.value === false) return { queued: 0, off: true }
  const { data: milestones } = must(await fetchAllSettled(() => supabase.from('loan_milestones')
    .select('id, loan_id, milestone_key, reached_at').gte('reached_at', recentSince(now.getTime())).order('id')))
  if (!milestones.length) return { queued: 0 }
  const loanIds = milestones.map((m) => m.loan_id)
  const stops = await loadStops()
  // Before migration 0106: no outbox, nothing to line up.
  if (!stops.ready) return { queued: 0, off: true }
  const [texting, loans, existing, waiting] = await Promise.all([
    loadTexting(),
    inIds('loans', 'id, business_id, contact_id, borrower_name, borrower_first, scenario_auto, scenario_override', 'id', loanIds),
    inIds('text_outbox', 'id, ref_key, source_ref, status', 'source_ref', loanIds),
    supabase.from('text_outbox').select('id', { count: 'exact', head: true }).eq('status', 'waiting').gte('expires_at', now.toISOString()).then(must),
  ])
  const contacts = await inIds('contacts', 'id, name, phone', 'id', loans.map((l) => l.contact_id))
  const dnc = await fetchDncSet(contacts.map((c) => textPhone(c.phone)))
  const { rows, replaced, skipped } = buildStatusTexts({ milestones, loans, contacts, existing, waiting: waiting.count, stopped: stops.stopped, dnc, texting })
  if (replaced.length) must(await supabase.from('text_outbox').update({ status: 'skipped', skip_reason: 'newer_update' }).in('id', replaced).eq('status', 'waiting'))
  // ref_key is unique, so the same milestone can't be lined up twice.
  if (rows.length) must(await supabase.from('text_outbox').upsert(rows, { onConflict: 'ref_key', ignoreDuplicates: true }))
  return { queued: rows.length, skipped }
}

// Only a text still waiting changes; false when it was already dealt with.
async function settle(id, patch) {
  const { data } = must(await supabase.from('text_outbox').update(patch).eq('id', id).eq('status', 'waiting').select('id'))
  return data.length > 0
}
export const markOpened = (id) => settle(id, { opened_at: new Date().toISOString() })
export const skipText = (id) => settle(id, { status: 'skipped', skip_reason: 'skipped' })
export const markSent = (id, body) => settle(id, { status: 'sent', sent_at: new Date().toISOString(), body })

// The FollowUpBoss note, as the Dialer's Log text writes it. -> an error string or null
export async function noteText(contactId, body) {
  const s = summarizeResult(await invokeCrmAction(buildActionRequest({ action: 'add_note', contactId, body: `Texted: ${body}` })), 'bay')
  return s.tone === 'ok' ? null : s.text
}
