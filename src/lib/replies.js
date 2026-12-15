// Replied to you (spec 2026-12-10 Replies): v_reply_candidates rows, minus
// automated senders, shaped for Today. Done keeps that one email out for good
// (queue_snoozes, far-future until, same row shape as snoozeItem in snooze.js);
// a newer email has a new key and comes back on its own.
import { supabase, isDemoMode } from './supabase'

export const DEFAULT_BLOCKLIST = ['noreply', 'no-reply', 'notifications', 'mailer-daemon']
export const DONE_UNTIL = '9999-12-31T00:00:00Z'

// extra: settings.automated_senders.addresses (full addresses or '@domain').
// from may be a bare address or "Name <address>".
export function isAutomated(from, extra = []) {
  const f = String(from || '').trim().toLowerCase()
  if (!f) return false
  if (DEFAULT_BLOCKLIST.some((w) => f.includes(w))) return true
  return extra.some((e) => {
    const x = String(e || '').trim().toLowerCase()
    return x && (x.startsWith('@') ? f.endsWith(x) || f.includes(`${x}>`) : f === x || f.includes(`<${x}>`))
  })
}

const firstLine = (s) => String(s || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || ''

export function agoText(at, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(at).getTime()) / 60_000))
  const say = (n, w) => `emailed ${n} ${w}${n === 1 ? '' : 's'} ago`
  if (mins < 60) return say(mins, 'minute')
  if (mins < 1440) return say(Math.round(mins / 60), 'hour')
  return say(Math.round(mins / 1440), 'day')
}

export function repliesFrom(rows, { blocklist = [], now = Date.now() } = {}) {
  return (rows || [])
    .filter((r) => !isAutomated(r.from_email, blocklist))
    .map((r) => ({
      id: r.id,
      contact_id: r.contact_id,
      business_id: r.business_id,
      name: r.name,
      email: r.email || r.from_email || null,
      at: r.occurred_at,
      subject: r.subject || '',
      why: firstLine(r.body) || r.subject || 'Replied by email',
      sub: agoText(r.occurred_at, now),
    }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
}

// item.key is the queue key, 'reply:<activity id>'.
export async function markReplyDone(item) {
  if (isDemoMode) return { error: null }
  return supabase
    .from('queue_snoozes')
    .upsert({ item_key: item.key, until: DONE_UNTIL, count: 1, updated_at: new Date().toISOString() }, { onConflict: 'user_id,item_key' })
}
