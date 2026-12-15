import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useBusiness } from '../context/BusinessContext'
import { isDemoMode as noDb } from '../lib/supabase'
import { syncHealth } from '../lib/syncHealth'
import { useSyncHealth } from '../lib/useSyncHealth'
import { useNow } from '../lib/useNow'
import { openSearch } from './SearchPalette'
import { SYNC_DOT } from './PageHeader'
import NewMenu from './NewMenu'
import Icon, { LogoMark } from './Icon'
import { usePriorityQueue } from '../lib/usePriorityQueue'
import { urgentCount } from '../lib/priorityQueue'
import { canVisit, roleLabel } from '../lib/roles'
import { peopleHref } from '../lib/navRedirects'
import { themeForDay } from '../lib/dialThemes'
import { SAVED_LISTS } from '../lib/todayQueue'
import { useReplies } from '../lib/useReplies'
import { loadSnoozes, isSnoozed } from '../lib/snooze'

// Navigation slim-down (spec 2026-12-10): five main links, Saved lists, and
// More at the foot. Pipeline and People follow the business switch; each
// link also lights on the old routes it replaced (/bayway/pipeline,
// /mpg/contacts...). Saved lists are filters over Today (/?list=...): the
// one open lights, Today lights only when no filter is on. Drafts and Past
// clients also light on their own pages, which still open.
const MAIN = [
  { to: '/', icon: 'home', label: 'Today', on: /^\/$/, urgent: true, replies: true },
  { to: '/pipeline', icon: 'pipeline', label: 'Pipeline', on: /^\/((mpg|bayway)\/)?pipeline/ },
  { to: '/people', icon: 'users', label: 'People', on: /^\/(people|contacts|activity|(mpg|bayway)\/(contacts|activity|partners))(\/|$)/ },
  { to: '/calendar', icon: 'calendar', label: 'Calendar', on: /^\/calendar/ },
  { to: '/reports', icon: 'reports', label: 'Reports', on: /^\/(reports|analytics|bayway\/(loans|tune-up))/ },
]
// Labels and order come from SAVED_LISTS (the Today page's own list); icons
// and the old pages that also light a list live here.
const LIST_LOOK = {
  calls: { icon: 'phone' },
  files: { icon: 'doc' },
  partners: { icon: 'users' },
  theme: { icon: 'star' },
  quiet: { icon: 'clock' },
  past_clients: { icon: 'star', also: /^\/bayway\/opportunities/ },
  drafts: { icon: 'doc', also: /^\/bayway\/drafts/ },
}
const LIST_KEYS = new Set(SAVED_LISTS.map((l) => l.key))
// The Workbench was the old home of calls and files; the owner lands on Today.
const WORKBENCH_ON = /^\/(workbench|priority|bayway\/priority-leads)/
const SAVED = [
  ...SAVED_LISTS.map((l) => ({ to: `/?list=${l.key}`, list: l.key, label: l.label, ...LIST_LOOK[l.key] })),
  // The assistant has no Today; her home stays the Workbench.
  { to: '/workbench', icon: 'bench', label: 'Workbench', on: WORKBENCH_ON, only: 'assistant', urgent: true },
]
const MORE = [
  { to: '/tasks', icon: 'tasks', label: 'Tasks', on: /^\/tasks/ },
  { to: '/dialer', icon: 'phone', label: 'Power Dialer', on: /^\/dialer/ },
  { to: '/reference', icon: 'book', label: 'Reference', on: /^\/reference/ },
  { to: '/settings', icon: 'settings', label: 'Settings', on: /^\/(sync|settings|rate)/, sync: true },
]

// Green / amber / red: the last sync, at a glance (Sync Status has the detail).
function SyncMark() {
  const latest = useSyncHealth()
  const now = useNow(60_000)
  if (noDb || !latest) return null
  const h = syncHealth(latest, now)
  return <span data-sync-state={h.state} title={h.text} className="h-[7px] w-[7px] flex-none rounded-full" style={{ background: SYNC_DOT[h.state] }} />
}

function Item({ to, icon, on, children, badge, onNavigate, sync }) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      aria-current={on ? 'page' : undefined}
      className={`flex min-h-[32px] items-center gap-2.5 rounded-lg px-2.5 text-body ${
        on
          ? 'bg-[color:var(--chrome-soft)] font-semibold text-[color:var(--chrome)]'
          : 'font-medium text-muted hover:bg-hoverbg hover:text-[color:var(--text)]'
      }`}
    >
      <Icon name={icon} size={16} strokeWidth={1.8} />
      <span className="flex-1 truncate">{children}</span>
      {badge != null && (
        <span data-badge className="rounded-full bg-[color:var(--text)] px-1.5 text-micro font-semibold leading-[17px] text-white">{badge}</span>
      )}
      {sync && <SyncMark />}
    </Link>
  )
}

// Replies still waiting on him: the viewed book's, minus any he marked done or
// snoozed (queue_snoozes, the same rows Today hides them by; Done is a snooze
// far in the future). Owner only: useReplies is empty for anyone else, so the
// snoozes are not read for them either.
function useReplyCount(biz, enabled) {
  const replies = useReplies()
  const [snoozes, setSnoozes] = useState([])
  useEffect(() => {
    if (!enabled) return undefined
    let live = true
    const load = () =>
      Promise.resolve(loadSnoozes())
        .then((rows) => live && setSnoozes(rows))
        .catch(() => {})
    load()
    window.addEventListener('today:changed', load)
    window.addEventListener('focus', load)
    return () => {
      live = false
      window.removeEventListener('today:changed', load)
      window.removeEventListener('focus', load)
    }
  }, [enabled])
  if (!enabled) return 0
  const byKey = new Map(snoozes.map((s) => [s.item_key, s]))
  return replies.filter((r) => (biz === 'all' || r.business_id === biz) && !isSnoozed(byKey.get(`reply:${r.id}`))).length
}

function GroupLabel({ children, dot }) {
  return (
    <div className="flex items-center gap-1.5 px-2.5 pb-1 text-micro font-semibold uppercase tracking-[.5px] text-dim">
      {dot && <span aria-hidden="true" className="h-[7px] w-[7px] rounded-full" style={{ background: dot }} />}
      {children}
    </div>
  )
}

export default function Sidebar({ onNavigate }) {
  const { signOut, isDemoMode, role, userName, session } = useAuth()
  const { biz } = useBusiness()
  const { pathname, search } = useLocation()
  const listParam = new URLSearchParams(search).get('list')
  // "Act now" count (buckets 1-3) for the current filter; same data as /priority.
  const { queue } = usePriorityQueue(biz)
  const urgent = urgentCount(queue)
  const replyCount = useReplyCount(biz, role === 'owner')
  // The assistant sees only what she can open (lib/roles).
  const allowed = (list) => list.filter((it) => canVisit(role, it.to) && (!it.only || it.only === role))
  const main = allowed(MAIN)
  const saved = allowed(SAVED)
  const more = allowed(MORE)
  const moreOpen = more.some((it) => it.on.test(pathname))
  const themeToday = themeForDay(new Date().getDay())?.label
  const themeLabel = (fallback) => (themeToday ? `Theme: ${themeToday}` : fallback)
  const isOn = (it) =>
    it.list ? (pathname === '/' && listParam === it.list) || !!it.also?.test(pathname) : it.to === '/' ? (pathname === '/' && !LIST_KEYS.has(listParam)) || WORKBENCH_ON.test(pathname) : it.on.test(pathname)
  const renderItem = (it) => (
    <Item
      key={it.to}
      onNavigate={onNavigate}
      to={it.label === 'People' ? peopleHref(pathname) : it.to}
      icon={it.icon}
      on={isOn(it)}
      badge={it.urgent ? urgent + (it.replies ? replyCount : 0) || null : null}
      sync={it.sync}
    >
      {it.list === 'theme' ? themeLabel(it.label) : it.label}
    </Item>
  )
  const shownName = userName || session?.user?.email || 'Signed in'
  const initials = shownName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <aside className="flex h-full w-[216px] flex-none flex-col gap-3 overflow-y-auto border-r border-line bg-panel px-3 py-4">
      <div className="flex items-center gap-2 px-1">
        <LogoMark size={26} />
        <div className="truncate text-ui font-bold tracking-[-0.3px]">
          Atkinson <span className="font-normal text-muted">Sales OS</span>
        </div>
      </div>

      {/* Looks like a search field; opens the search palette. */}
      <button
        type="button"
        onClick={() => {
          onNavigate?.()
          openSearch()
        }}
        className="flex h-[34px] flex-none items-center gap-2 rounded-lg border border-line2 bg-panel px-2.5 text-left text-body text-dim"
      >
        <Icon name="search" size={16} />
        <span className="flex-1">Search</span>
        <span className="rounded-md border border-line2 px-1.5 text-micro">Ctrl K</span>
      </button>

      {/* Phones: + New lives here (the desktop top bar has it otherwise). */}
      {onNavigate && <NewMenu onBeforePick={onNavigate} />}

      <nav aria-label="Main" className="flex flex-1 flex-col gap-3">
        <div className="flex flex-col gap-px">{main.map(renderItem)}</div>
        {saved.length > 0 && (
          <div role="group" aria-label="Saved lists" className="flex flex-col gap-px">
            <GroupLabel>Saved lists</GroupLabel>
            {saved.map(renderItem)}
          </div>
        )}
        {more.length > 0 && (
          <details open={moreOpen} className="group mt-auto flex flex-col gap-px">
            <summary className="flex min-h-[32px] cursor-pointer list-none [&::-webkit-details-marker]:hidden items-center gap-2.5 rounded-lg px-2.5 text-body font-medium text-muted hover:bg-hoverbg hover:text-[color:var(--text)]">
              <Icon name="menu" size={16} strokeWidth={1.8} />
              <span className="flex-1">More</span>
              <span aria-hidden="true" className="text-caption transition-transform group-open:rotate-180">⌄</span>
            </summary>
            {more.map(renderItem)}
          </details>
        )}
      </nav>

      <div className="flex items-center gap-2 border-t border-line px-1 pt-2.5">
        <div className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full bg-line text-caption font-semibold text-ink2">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-body font-semibold">{shownName}</div>
          <div className="flex items-center gap-1 text-caption text-dim">
            <span className="truncate">{roleLabel(role)}</span>
            {!isDemoMode && (
              <button onClick={signOut} className="flex-none rounded-md px-1 text-caption text-dim hover:text-[color:var(--text)]">
                Sign out
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  )
}
