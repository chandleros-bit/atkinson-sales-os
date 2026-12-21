// Home's Daily progress ring and Streak cards (Updog specs Release 1 #8,
// 04-screens/00-home.md). Bayway only: on the MPG view the ring says so.
import { BUCKETS, DAILY_GOAL, personalBest, recentWorkdays, streakFor } from '../lib/points'

const R = 54
const C = 2 * Math.PI * R
const shortDay = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}
const weekdayLetter = (key) => 'SMTWTFS'[new Date(`${key}T12:00:00Z`).getUTCDay()]

// Four bucket arcs, end to end, filling up to the goal.
function Ring({ buckets, total }) {
  let start = 0
  const arcs = BUCKETS.map((b) => {
    const share = Math.min(buckets[b.key] || 0, Math.max(DAILY_GOAL - start, 0))
    const arc = { ...b, len: (share / DAILY_GOAL) * C, offset: (start / DAILY_GOAL) * C }
    start += share
    return arc
  })
  return (
    <svg width="128" height="128" viewBox="0 0 128 128" role="img" aria-label={`${total} of ${DAILY_GOAL} points today`} className="flex-none">
      <circle cx="64" cy="64" r={R} fill="none" stroke="var(--line)" strokeWidth="12" />
      {arcs.filter((a) => a.len > 0).map((a) => (
        <circle key={a.key} cx="64" cy="64" r={R} fill="none" stroke={a.color} strokeWidth="12"
          strokeDasharray={`${a.len} ${C}`} strokeDashoffset={-a.offset} transform="rotate(-90 64 64)" />
      ))}
      <text x="64" y="62" textAnchor="middle" className="num" style={{ font: '600 26px var(--font-sans, inherit)', fill: 'var(--text)' }}>{total}</text>
      <text x="64" y="82" textAnchor="middle" style={{ font: '12px var(--font-sans, inherit)', fill: 'var(--muted)' }}>/ {DAILY_GOAL}</text>
    </svg>
  )
}

export function DailyProgress({ days, today, mpgOnly }) {
  const day = days.get(today) ?? { total: 0, buckets: {} }
  const best = personalBest(days)
  return (
    <section data-daily-progress className="cc-card flex flex-col gap-3 p-5">
      <h2 className="text-lead font-semibold tracking-[-0.2px]">Daily progress</h2>
      {mpgOnly ? (
        <p className="text-body text-muted">Points track Bayway work only.</p>
      ) : (
        <>
          <div className="flex items-center gap-5">
            <Ring buckets={day.buckets} total={day.total} />
            <ul className="flex min-w-0 flex-col gap-1">
              {BUCKETS.map((b) => (
                <li key={b.key} className="flex items-center gap-2 text-body">
                  <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: b.color }} />
                  <span className="text-muted">{b.label}</span>
                  <span className="num ml-auto pl-3 font-semibold">{day.buckets[b.key] || 0}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-caption text-muted">
            {day.total === 0 ? `0 / ${DAILY_GOAL} · Log a call to start` : day.total >= DAILY_GOAL ? 'Goal reached today' : `${DAILY_GOAL - day.total} to go`}
            {best && <> · Personal best: <span className="num">{best.total}</span> pts · {shortDay(best.day)}</>}
          </p>
        </>
      )}
    </section>
  )
}

export function Streak({ days, today }) {
  const n = streakFor(days, today)
  const week = recentWorkdays(days, today, 7)
  return (
    <section data-streak className="cc-card flex flex-col gap-3 p-5">
      <h2 className="text-lead font-semibold tracking-[-0.2px]">Streak</h2>
      <div>
        <span className="num text-display font-semibold">{n}</span>
        <span className="ml-2 text-body text-muted">{n === 1 ? 'workday' : 'workdays'} in a row at {DAILY_GOAL}</span>
      </div>
      <ol aria-label="Last 7 workdays" className="flex gap-2">
        {week.map((w) => (
          <li key={w.day} title={`${shortDay(w.day)}: ${w.met ? 'reached' : w.today ? 'in progress' : 'missed'}`} className="flex flex-col items-center gap-1">
            <span data-day-met={w.met ? 'yes' : w.today ? 'today' : 'no'}
              className={`h-4 w-4 rounded-full border-2 ${w.met ? 'border-[color:var(--bay)] bg-[color:var(--bay)]' : w.today ? 'border-dashed border-line2' : 'border-line2'}`} />
            <span className="text-micro text-dim">{weekdayLetter(w.day)}</span>
          </li>
        ))}
      </ol>
      <p className="text-caption text-muted">Weekends and bank holidays don&apos;t break it.</p>
    </section>
  )
}
