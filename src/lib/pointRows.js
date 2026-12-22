// The rows points are scored from, read the same way by the app
// (activityLogs.js) and the briefing email (daily-briefing), so the two agree.
// db: a Supabase client. fetchAll: that side's paging reader. since: ISO.
export const POINT_DAYS_BACK = 400

export async function loadPointRows(db, fetchAll, since) {
  const [activities, logs] = await Promise.all([
    fetchAll(() => db.from('activities')
      .select('id, business_id, type, direction, occurred_at, notes, outcome:raw->>outcome')
      .eq('business_id', 'bay').in('type', ['call', 'text']).gte('occurred_at', since).order('id')),
    fetchAll(() => db.from('activity_logs')
      .select('id, business_id, kind, duration_band, occurred_at')
      .gte('occurred_at', since).order('id')),
  ])
  return { activities, logs }
}
