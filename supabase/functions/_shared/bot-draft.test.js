import { describe, it, expect } from 'vitest'
import { BOT_MARKER, isBotDraftBody, parseBotDraft, draftRow } from './bot-draft.ts'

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
})
