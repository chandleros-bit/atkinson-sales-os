// Claude Duet writes drafts as FUB notes (spec 2026-12-10 Duet, section 2):
//   [CA bot draft]
//   bot: quiet_followup
//   type: email
//   subject: {subject}
//   ---
//   {body}
// Enrichment results are notes too (spec 2026-12-15: no FUB custom fields):
//   [CA enrich]
//   status: matched | needs title rep | not found
//   checked: YYYY-MM-DD
//   ---
//   {what Duet found}
// Pure: recognize, parse, and build the bot_drafts row.
export const BOT_MARKER = '[CA bot draft]'
export const ENRICH_MARKER = '[CA enrich]'
const TYPES = new Set(['email', 'gbp_post', 'blog', 'newsletter', 'text', 'other'])

// FUB can hand notes back as HTML. Turn block breaks into newlines, drop the
// remaining tags, decode the few entities that matter, so the marker/fields/
// separator checks see plain lines. Plain-text notes pass through untouched.
export function normalizeNoteBody(body) {
  let s = String(body || '').replace(/\r\n?/g, '\n')
  if (/<\/?[a-z][^>]*>/i.test(s)) {
    s = s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
  }
  return s
}

// The marker must open the note (leading whitespace is fine); a body that only
// mentions it further down is an ordinary note.
export const isBotDraftBody = (body) => normalizeNoteBody(body).trimStart().startsWith(BOT_MARKER)

// Either of Duet's notes. Stored as bot_note, so neither counts as a human touch.
export const isBotNoteBody = (body) => {
  const s = normalizeNoteBody(body).trimStart()
  return s.startsWith(BOT_MARKER) || s.startsWith(ENRICH_MARKER)
}

const ENRICH_STATUS = new Set(['matched', 'needs title rep', 'not found'])

// -> { status, checked, body } or { error }. Header fields are read only
// above the --- line, so a body line can't pose as one. A missing --- or an
// empty body is fine (a "not found" may have nothing to say).
export function parseEnrichNote(text) {
  const s = normalizeNoteBody(text).trimStart()
  if (!s.startsWith(ENRICH_MARKER)) return { error: 'no marker' }
  const sep = s.match(/^---[ \t]*$/m)
  const head = s.slice(ENRICH_MARKER.length, sep ? sep.index : undefined)
  const body = sep ? s.slice(sep.index + sep[0].length).trim() : ''
  const field = (k) => head.match(new RegExp(`^[ \\t]*${k}:[ \\t]*(.*)$`, 'mi'))?.[1]?.trim() || ''
  const status = field('status').toLowerCase()
  if (!ENRICH_STATUS.has(status)) return { error: 'bad status' }
  const checked = field('checked')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checked)) return { error: 'bad checked' }
  return { status, checked, body }
}

export function parseBotDraft(text) {
  const s = normalizeNoteBody(text).trimStart()
  if (!s.startsWith(BOT_MARKER)) return { error: 'no marker' }
  const sep = s.match(/^---[ \t]*$/m)
  if (!sep) return { error: 'no ---' }
  const head = s.slice(BOT_MARKER.length, sep.index)
  const body = s.slice(sep.index + sep[0].length).trim()
  if (!body) return { error: 'empty body' }
  const field = (k) => head.match(new RegExp(`^[ \\t]*${k}:[ \\t]*(.*)$`, 'mi'))?.[1]?.trim() || null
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

// Sweep stored bot_note activities into draft rows. Pure.
// notes: [{ id, external_id, contact_id, raw }]; contactsById: Map<id, {id, name, email}>.
// The FUB note id comes from external_id ("note-123"), falling back to raw.id.
// Skipped entries are human-readable warnings for the sync message.
export function draftsFromBotNotes(notes, contactsById) {
  const drafts = []
  const skipped = []
  for (const n of notes || []) {
    // bot_note also holds [CA enrich] notes: not drafts, and not worth a warning.
    if (!isBotDraftBody(n.raw?.body)) continue
    const fromExternal = String(n.external_id || '').replace(/^note-/, '')
    const noteId = fromExternal || (n.raw?.id != null ? String(n.raw.id) : '')
    if (!noteId) {
      skipped.push(`bot draft note ${n.id}: no note id`)
      continue
    }
    const parsed = parseBotDraft(n.raw?.body)
    if (parsed.error) {
      skipped.push(`bot draft note ${noteId}: ${parsed.error}`)
      continue
    }
    drafts.push(draftRow(parsed, { noteId, contact: contactsById?.get(n.contact_id) || { id: n.contact_id } }))
  }
  return { drafts, skipped }
}
