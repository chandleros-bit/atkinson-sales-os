// Claude Duet writes drafts as FUB notes (spec 2026-12-10 Duet, section 2):
//   [CA bot draft]
//   bot: quiet_followup
//   type: email
//   subject: {subject}
//   ---
//   {body}
// Pure: recognize, parse, and build the bot_drafts row.
export const BOT_MARKER = '[CA bot draft]'
const TYPES = new Set(['email', 'gbp_post', 'blog', 'newsletter', 'text', 'other'])

// The marker must open the note (leading whitespace is fine); a body that only
// mentions it further down is an ordinary note.
export const isBotDraftBody = (body) => String(body || '').trimStart().startsWith(BOT_MARKER)

export function parseBotDraft(text) {
  const s = String(text || '').replace(/\r\n/g, '\n').trimStart()
  if (!s.startsWith(BOT_MARKER)) return { error: 'no marker' }
  const cut = s.indexOf('\n---\n')
  if (cut === -1) return { error: 'no ---' }
  const head = s.slice(BOT_MARKER.length, cut)
  const body = s.slice(cut + 5).trim()
  if (!body) return { error: 'empty body' }
  const field = (k) => head.match(new RegExp(`^\\s*${k}:\\s*(.*)$`, 'mi'))?.[1]?.trim() || null
  return { bot: field('bot') || 'bot', type: field('type') || 'email', subject: field('subject'), body }
}

export function draftRow(d, { noteId, contact }) {
  return {
    business_id: 'bay',
    bot: d.bot,
    draft_type: TYPES.has(d.type) ? d.type : 'other',
    contact_id: contact.id,
    to_name: contact.name || null,
    to_email: contact.email || null,
    subject: d.subject,
    body: d.body,
    original_subject: d.subject,
    original_body: d.body,
    status: 'waiting',
    meta: { fub_note_id: String(noteId), source: 'duet' },
  }
}
