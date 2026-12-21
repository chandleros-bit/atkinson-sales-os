// Today's right column (spec 2026-12-10 Today, section 8): numbers, Going
// quiet, Bot, Next meeting. Each block a cc-card.
import { Link } from 'react-router-dom'
import TodayAgenda from '../TodayAgenda'
// Today's pace (todayPace.js), not reports.js's pace.
import { pace } from '../../lib/todayPace'
import { openPerson } from '../../lib/openPerson'

const INK = { bay: 'var(--bay)', mpg: 'var(--mpg)' }
const LABEL = { bay: 'Bayway calls', mpg: 'MPG outreach' }
const card = 'cc-card rounded-card border border-line bg-panel p-4 shadow-card'
const head = 'mb-2 text-micro font-semibold uppercase tracking-[.5px] text-dim'

export default function RightColumn({ numbers, quiet = [], drafts = [], enrich = null, now }) {
  return (
    <aside aria-label="Today's numbers and more" className="flex min-w-0 flex-col gap-4">
      <section className={card}>
        <h2 className={head}>Today&apos;s numbers</h2>
        {['bay', 'mpg'].map((b) => {
          const p = pace(numbers?.[b]?.done, numbers?.[b]?.target, now)
          return (
            <div key={b} data-numbers={b} className="mt-2">
              <div className="flex justify-between text-body">
                <span>{LABEL[b]}</span>
                <span className="num">
                  {p.done} / {p.target}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-[color:var(--line)]">
                <div className="h-1.5 rounded-full" style={{ width: `${p.pct}%`, background: INK[b] }} />
              </div>
              <div className={`mt-0.5 text-caption ${p.status === 'Behind' ? 'text-warn-ink' : 'text-pos-ink'}`}>{p.status}</div>
            </div>
          )
        })}
      </section>

      <section data-going-quiet className={card}>
        <h2 className={head}>Going quiet</h2>
        {quiet.length === 0 && <div className="text-body text-muted">Nothing past its limit.</div>}
        <ul className="flex flex-col gap-1.5">
          {quiet.slice(0, 3).map((q) => (
            <li key={q.contactId} className="flex justify-between gap-2 rounded-md bg-neg-bg px-2 py-1.5 text-body">
              <button type="button" onClick={() => openPerson(q.contactId)} className="truncate text-left font-semibold">
                {q.name || '(no name)'}
              </button>
              <span className="num flex-none text-neg-ink">
                {q.daysSinceTouch} days / limit {q.limit}
              </span>
            </li>
          ))}
        </ul>
        {quiet.length > 3 && (
          <Link to="/today?list=quiet" className="mt-2 inline-block text-body font-semibold text-link">
            All {quiet.length}
          </Link>
        )}
      </section>

      <section data-bot-block className={card}>
        <h2 className={head}>Bot</h2>
        <Link to="/today?list=drafts" className="text-body font-semibold text-link">
          {drafts.length} draft{drafts.length === 1 ? '' : 's'} waiting
        </Link>
        {enrich?.line && (
          <>
            <div className="mt-2 text-body text-muted">{enrich.line}</div>
            <div data-enrich-bar className="mt-1 h-1.5 rounded-full bg-[color:var(--line)]">
              <div className="h-1.5 rounded-full bg-[color:var(--heading)]" style={{ width: `${enrich.pct}%` }} />
            </div>
          </>
        )}
      </section>

      <section className={card}>
        <h2 className={head}>Next meeting</h2>
        <TodayAgenda bare />
      </section>
    </aside>
  )
}
