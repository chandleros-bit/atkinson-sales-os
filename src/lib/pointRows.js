// The rows points are scored from, read the same way by the app
// (activityLogs.js) and the briefing email (daily-briefing), so the two agree.
// db: a Supabase client. fetchAll: that side's paging reader. since: ISO.
export const POINT_DAYS_BACK = 400

// Texts marked sent in Today (text_outbox) score like any other text. They go
// from the LO's own phone, so FollowUpBoss only has a note, never a text to
// count twice. Before migration 0106 there are none.
const noTable = (e) => /relation .* does not exist|could not find the table/i.test(String(e?.message || ''))
const sentTexts = (db, fetchAll, since) =>
  fetchAll(() => db.from('text_outbox').select('id, business_id, sent_at').eq('status', 'sent').gte('sent_at', since).order('id'))
    .then((rows) => rows.map((t) => ({ id: t.id, business_id: t.business_id, type: 'text', direction: 'outbound', occurred_at: t.sent_at })), (e) => {
      if (noTable(e)) return []
      throw e
    })

export async function loadPointRows(db, fetchAll, since) {
  const [activities, logs, texts] = await Promise.all([
    fetchAll(() => db.from('activities')
      .select('id, business_id, type, direction, occurred_at, notes, outcome:raw->>outcome')
      .eq('business_id', 'bay').in('type', ['call', 'text']).gte('occurred_at', since).order('id')),
    fetchAll(() => db.from('activity_logs')
      .select('id, business_id, kind, duration_band, occurred_at')
      .gte('occurred_at', since).order('id')),
    sentTexts(db, fetchAll, since),
  ])
  return { activities: [...activities, ...texts], logs }
}
