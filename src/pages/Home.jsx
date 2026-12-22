// Home, the first page (Updog specs Release 1 #7, 04-screens/00-home.md).
// The shell: the greeting, Open Today with what's left in the queue, and the
// daily digest's Up next and Open tasks. Today stays as it is at /today.
// Release 1 #8 adds the Daily progress ring and the Streak (Bayway points).
// M2 adds Goals: the first three as rings, the rest on Reports > Effort.
// M3 adds Birthdays and Anniversaries (Bayway), today through 7 days.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useBusiness } from '../context/BusinessContext'
import { supabase, isDemoMode } from '../lib/supabase'
import { firstWord } from '../lib/names'
import { sourceToBiz, timeLabel } from '../lib/calendar'
import { todayEvents } from '../lib/calendarRail'
import { dueLabel } from '../lib/tasks'
import { usePriorityQueue } from '../lib/usePriorityQueue'
import { urgentCount } from '../lib/priorityQueue'
import { useTodayEvents, todayWindow } from '../lib/useTodayEvents'
import { greetingFor, dateLineFor, upNext, dueTasks, openTodayLabel } from '../lib/homeDigest'
import { friendlyError } from '../lib/friendlyError'
import { usePoints } from '../lib/activityLogs'
import { useOccasions } from '../lib/occasionsData'
import { occasionDetail, whenLabel } from '../lib/occasions'
import { centralDay } from '../lib/points'
import { useGoals } from '../lib/goalsData'
import { DailyProgress, Streak } from '../components/PointsCards'
import GoalsCard from '../components/GoalsCard'
import PageHeader from '../components/PageHeader'
import PersonLink from '../components/PersonLink'
import { openPerson } from '../components/PersonSheet'

const bizColor = (biz) => (biz === 'mpg' ? 'var(--mpg)' : biz === 'bay' ? 'var(--bay)' : 'var(--dim)')

// Open tasks due by the end of today, both books (filtered on the page).
function useDueTasks() {
  const [state, setState] = useState({ rows: [], loading: !isDemoMode, error: null })
  const [bump, setBump] = useState(0)
  // A task finished anywhere (Quick Actions) reloads the list.
  useEffect(() => {
    const on = () => setBump((n) => n + 1)
    window.addEventListener('crm-action:done', on)
    return () => window.removeEventListener('crm-action:done', on)
  }, [])
  useEffect(() => {
    if (isDemoMode) return
    let alive = true
    ;(async () => {
      const { data, error } = await supabase
        .from('v_tasks')
        .select('id, title, contact_id, contact_name, crm_profile_url, business_id, due_at')
        .lt('due_at', todayWindow().to)
        .order('due_at', { ascending: true })
        .limit(200)
      if (alive) setState({ rows: data || [], loading: false, error: error ? friendlyError(error) : null })
    })()
    return () => {
      alive = false
    }
  }, [bump])
  return state
}

function Section({ title, link, children, name }) {
  return (
    <section data-digest={name} className="flex min-w-0 flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-micro font-semibold uppercase tracking-[.5px] text-dim">{title}</h3>
        {link}
      </div>
      {children}
    </section>
  )
}

const LINK = 'text-body font-semibold text-[color:var(--chrome)] hover:underline'
const Empty = ({ children }) => <p className="py-1 text-body text-muted">{children}</p>

// Birthdays or Anniversaries: three rows, then All N opens the rest in place.
function Occasions({ name, title, rows, state, mpgOnly, empty }) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, 3)
  const more = !mpgOnly && rows.length > 3 && (
    <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={LINK}>
      {all ? 'Show fewer' : `All ${rows.length}`}
    </button>
  )
  return (
    <Section name={name} title={title} link={more || null}>
      {mpgOnly ? <Empty>Tracked for Bayway only.</Empty>
        : state.loading ? <Empty>Loading…</Empty>
        : state.error ? <Empty>Couldn&apos;t load {title.toLowerCase()}.</Empty>
        : !rows.length ? <Empty>{empty}</Empty>
        : shown.map((o) => (
          <div key={o.key} data-occasion={o.kind} className="flex items-center gap-3 py-1">
            <span className="w-[68px] flex-none whitespace-nowrap text-body font-semibold first-letter:uppercase">{whenLabel(o)}</span>
            <span className="w-[3px] flex-none self-stretch rounded-full" style={{ background: 'var(--bay)' }} />
            <div className="min-w-0 flex-1">
              <PersonLink id={o.contactId} className="block max-w-full truncate text-body font-semibold">{o.name}</PersonLink>
              <div className="truncate text-caption text-muted">{[occasionDetail(o), o.handled && 'Reached out today'].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
        ))}
    </Section>
  )
}

export default function Home() {
  const me = firstWord(useAuth()?.userName)
  const { biz, matches } = useBusiness()
  const { queue } = usePriorityQueue(biz)
  const left = urgentCount(queue)
  const events = useTodayEvents()
  const tasks = useDueTasks()
  const points = usePoints()
  const goals = useGoals(points, { enabled: biz !== 'mpg' })
  const occasions = useOccasions({ enabled: biz !== 'mpg' })
  const now = Date.now()

  const next = useMemo(() => upNext(todayEvents(events.rows.filter((e) => matches(sourceToBiz(e.source_account))), now), now), [events.rows, matches, now])
  const due = useMemo(() => dueTasks(tasks.rows.filter((r) => matches(r.business_id)), now), [tasks.rows, matches, now])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={dateLineFor(new Date(now))}
        title={me ? `${greetingFor(new Date(now))}, ${me}` : greetingFor(new Date(now))}
        actions={
          <Link to="/today" data-open-today className="inline-flex min-h-[40px] items-center rounded-full bg-[color:var(--chrome)] px-4 text-body font-semibold text-white hover:opacity-90">
            {openTodayLabel(left)} →
          </Link>
        }
      />

      {points.on && !points.loading && !points.error && (
        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          <DailyProgress days={points.days} today={centralDay(now)} mpgOnly={biz === 'mpg'} />
          <Streak days={points.days} today={centralDay(now)} />
          {(goals.ready || biz === 'mpg') && <GoalsCard goals={goals.goals} loading={goals.loading} error={goals.error} mpgOnly={biz === 'mpg'} limit={3} />}
        </div>
      )}

      <section data-digest-card className="cc-card flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lead font-semibold tracking-[-0.2px]">Daily digest</h2>
          <span className="text-caption text-dim">Also in your 7:30 briefing email</span>
        </div>
        {/* Four sections until the rest of the digest arrives, then three columns. */}
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
          <Section name="up-next" title="Up next" link={<Link to="/calendar" className={LINK}>Calendar →</Link>}>
            {events.loading && <Empty>Loading…</Empty>}
            {!events.loading && events.error && <Empty>Couldn&apos;t load the calendar.</Empty>}
            {!events.loading && !events.error && !next.length && <Empty>Nothing else on the calendar today.</Empty>}
            {!events.loading && !events.error && next.map((e) => {
              const Row = e.os ? 'button' : 'div'
              return (
                <Row key={e.id} data-up-next {...(e.os ? { type: 'button', onClick: () => openPerson(e.contact_id) } : {})}
                  className={`flex items-center gap-3 py-1 text-left ${e.os ? 'hover:bg-hoverbg' : ''}`}>
                  <span className="num w-[68px] flex-none whitespace-nowrap text-body font-semibold">{e.is_all_day ? 'All day' : timeLabel(e)}</span>
                  <span className="w-[3px] flex-none self-stretch rounded-full" style={{ background: bizColor(sourceToBiz(e.source_account)) }} />
                  <span className="min-w-0 flex-1 truncate text-body">{e.title || '(no title)'}</span>
                </Row>
              )
            })}
          </Section>

          <Section name="open-tasks" title="Open tasks"
            link={<Link to="/tasks" className={LINK}>{due.total > due.rows.length ? `All ${due.total} →` : 'Tasks →'}</Link>}>
            {tasks.loading && <Empty>Loading…</Empty>}
            {!tasks.loading && tasks.error && <Empty>Couldn&apos;t load tasks.</Empty>}
            {!tasks.loading && !tasks.error && !due.rows.length && <Empty>Nothing due today.</Empty>}
            {!tasks.loading && !tasks.error && due.rows.map((r) => (
              <div key={r.id} data-open-task className="flex items-center gap-3 py-1">
                <span className="w-[3px] flex-none self-stretch rounded-full" style={{ background: bizColor(r.business_id) }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-body font-semibold">{r.title || '(untitled task)'}</div>
                  <div className="truncate text-caption text-muted">
                    {r.contact_name && <><PersonLink id={r.contact_id} url={r.crm_profile_url}>{r.contact_name}</PersonLink> · </>}
                    {dueLabel(r.due_at, now)}
                  </div>
                </div>
              </div>
            ))}
          </Section>

          <Occasions name="birthdays" title="Birthdays" rows={occasions.birthdays} state={occasions} mpgOnly={biz === 'mpg'}
            empty={occasions.birthdaysOnFile ? 'None this week.' : "No birthdays on file yet. Add one on a person's page."} />
          <Occasions name="anniversaries" title="Anniversaries" rows={occasions.anniversaries} state={occasions} mpgOnly={biz === 'mpg'} empty="None this week." />
        </div>
      </section>
    </div>
  )
}
