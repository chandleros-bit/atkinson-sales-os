// Today's Bot block: Duet's past-client enrichment (v_enrich_progress,
// migrations 0091, 0093: read from [CA enrich] notes). Pure, plus one loader.
import { supabase, isDemoMode } from './supabase'

const centralKey = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(t))

export function enrichLine(row, now = Date.now()) {
  if (!row?.last_date) return null
  // Yesterday on the Central calendar: step the date string back a day at noon UTC, so DST nights can't skew it.
  const yesterday = new Date(new Date(`${centralKey(now)}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10)
  const when = row.last_date >= yesterday ? 'Last night' : new Date(`${row.last_date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${when}: ${row.last_checked} checked, ${row.last_matched} matched, ${row.last_title_rep} need the title rep`
}

export const enrichPct = (row) => (Number(row?.total) > 0 ? Math.min(100, Math.max(0, Math.round((Number(row.checked) / Number(row.total)) * 100))) || 0 : 0)

export async function loadEnrichProgress() {
  if (isDemoMode) return null
  const { data, error } = await supabase.from('v_enrich_progress').select('*').maybeSingle()
  if (error) throw error
  return data
}
