import { describe, it, expect } from 'vitest'
import { BOT_MARKER, isBotDraftBody, parseBotDraft, draftRow, draftsFromBotNotes } from './bot-draft.ts'

const body = `[CA bot draft]\nbot: quiet_followup\ntype: email\nsubject: Checking in on your file\n---\nHi Marcus,\n\nQuick check on the W-2s.\n\nChandler`

describe('bot-draft notes', () => {
  it('spots the marker on the first line', () => {
    expect(BOT_MARKER).toBe('[CA bot draft]')
    expect(isBotDraftBody(body)).toBe(true)
    expect(isBotDraftBody('  [CA bot draft]\nbot: x')).toBe(true)
    expect(isBotDraftBody('\n\n[CA bot draft]\nbot: x')).toBe(true)
    expect(isBotDraftBody('Called, left VM')).toBe(false)
    expect(isBotDraftBody('Note to self\n[CA bot draft]\nbot: x')).toBe(false)
    expect(isBotDraftBody(null)).toBe(false)
  })
  it('parses a valid draft', () => {
    expect(parseBotDraft(body)).toEqual({ bot: 'quiet_followup', type: 'email', subject: 'Checking in on your file', body: 'Hi Marcus,\n\nQuick check on the W-2s.\n\nChandler' })
  })
  it('refuses a missing marker, a missing ---, or an empty body', () => {
    expect(parseBotDraft('bot: x\n---\nhi').error).toBe('no marker')
    expect(parseBotDraft('[CA bot draft]\nbot: x\nsubject: y\nhi').error).toBe('no ---')
    expect(parseBotDraft('[CA bot draft]\nbot: x\n---\n   ').error).toBe('empty body')
  })
  it('builds the bot_drafts row', () => {
    const row = draftRow(parseBotDraft(body), { noteId: 777, contact: { id: 'c1', name: 'Marcus Ramirez', email: 'm@x.com' } })
    expect(row).toEqual({
      business_id: 'bay', bot: 'quiet_followup', draft_type: 'email', contact_id: 'c1', to_name: 'Marcus Ramirez', to_email: 'm@x.com',
      subject: 'Checking in on your file', body: 'Hi Marcus,\n\nQuick check on the W-2s.\n\nChandler',
      original_subject: 'Checking in on your file', original_body: 'Hi Marcus,\n\nQuick check on the W-2s.\n\nChandler',
      status: 'waiting', meta: { fub_note_id: '777', source: 'duet' },
    })
    expect(draftRow({ ...parseBotDraft(body), type: 'carrier pigeon' }, { noteId: 1, contact: { id: 'c1' } }).draft_type).toBe('other')
    expect(draftRow(parseBotDraft(body), { noteId: 1, contact: { id: 'c1' } }).to_email).toBe(null)
  })
  it('handles CRLF, an empty type line, a padded separator, and a trailing ---', () => {
    const want = { bot: 'quiet_followup', type: 'email', subject: 'S', body: 'Hi' }
    expect(parseBotDraft('[CA bot draft]\r\nbot: quiet_followup\r\ntype: email\r\nsubject: S\r\n---\r\nHi')).toEqual(want)
    // empty `type:` must not swallow the next line
    expect(parseBotDraft('[CA bot draft]\nbot: quiet_followup\ntype:\nsubject: S\n---\nHi')).toEqual(want)
    expect(parseBotDraft('[CA bot draft]\nbot: quiet_followup\nsubject: S\n---   \nHi')).toEqual(want)
    expect(parseBotDraft('[CA bot draft]\nbot: quiet_followup\nsubject: S\n---').error).toBe('empty body')
  })
  it('reads an HTML note body', () => {
    const html = '<p>[CA bot draft]</p><p>bot: quiet_followup</p><p>type: email</p><p>subject: A &amp; B</p><p>---</p><p>Hi Marcus,<br>Quick check.</p>'
    expect(isBotDraftBody(html)).toBe(true)
    expect(isBotDraftBody('<p>Called, left VM</p>')).toBe(false)
    expect(parseBotDraft(html)).toEqual({ bot: 'quiet_followup', type: 'email', subject: 'A & B', body: 'Hi Marcus,\nQuick check.' })
  })
})

describe('draftsFromBotNotes', () => {
  const contacts = new Map([['c1', { id: 'c1', name: 'Marcus Ramirez', email: 'm@x.com' }]])
  it('builds drafts, taking the note id from external_id then raw.id', () => {
    const { drafts, skipped } = draftsFromBotNotes(
      [
        { id: 'a1', external_id: 'note-777', contact_id: 'c1', raw: { id: 777, body } },
        { id: 'a2', external_id: '', contact_id: 'c1', raw: { id: 778, body } },
      ],
      contacts,
    )
    expect(skipped).toEqual([])
    expect(drafts.map((d) => d.meta.fub_note_id)).toEqual(['777', '778'])
    expect(drafts[0]).toMatchObject({ contact_id: 'c1', to_name: 'Marcus Ramirez', to_email: 'm@x.com' })
  })
  it('skips unparseable notes and notes with no id, never writing "undefined"', () => {
    const { drafts, skipped } = draftsFromBotNotes(
      [
        { id: 'a1', external_id: null, contact_id: 'c1', raw: { body } },
        { id: 'a2', external_id: 'note-5', contact_id: 'c1', raw: { id: 5, body: '[CA bot draft]\nbot: x\nno separator' } },
      ],
      contacts,
    )
    expect(drafts).toEqual([])
    expect(skipped).toEqual(['bot draft note a1: no note id', 'bot draft note 5: no ---'])
  })
  it('falls back to a bare contact when the contact row is missing', () => {
    const { drafts } = draftsFromBotNotes([{ id: 'a', external_id: 'note-9', contact_id: 'zz', raw: { body } }], new Map())
    expect(drafts[0]).toMatchObject({ contact_id: 'zz', to_name: null, to_email: null })
  })
})
