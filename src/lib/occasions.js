// Birthdays and closing anniversaries (Updog specs M3, 03-workflows.md §11).
// Pure, and shared by Home, the record page and the daily briefing, so all
// three agree. Bayway only. Dates are 'YYYY-MM-DD' keys, today is Central.
//
// - Birthday: contact_extras.birthday (0103), typed in on the record page.
// - Anniversary: the person's latest closing. FUB's closing date comes first,
//   then the county recording date (the same closing, filed days later), and a
//   newer funded loan replaces either. Shown from the first year on.
// - Feb 29 falls on Feb 28 in years without one.
import { chicagoDateKey, chicagoParts } from './briefingTime'

const DAY = 86_400_000
export const WEEK_DAYS = 7 // Home: today through 7 days
export const CHIP_DAYS = 14 // the chip on the record page
export const NO_YEAR = 1904 // a leap year, so Feb 29 can be stored
const SAME_CLOSING_DAYS = 60

const pad = (n) => String(n).padStart(2, '0')
const utc = (key) => Date.parse(`${key}T00:00:00Z`)
const between = (a, b) => Math.round((utc(b) - utc(a)) / DAY)
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
const dayOnly = (v) => /^\d{4}-\d{2}-\d{2}/.exec(String(v || ''))?.[0] || null

// The next time this month and day comes round, today included.
// -> { on: 'YYYY-MM-DD', inDays, years } (years since the base year) or null.
export function nextOccurrence(baseKey, todayKey) {
  const base = dayOnly(baseKey)
  if (!base) return null
  const [y, m, d] = base.split('-').map(Number)
  const inYear = (year) => `${year}-${pad(m)}-${pad(m === 2 && d === 29 && !isLeap(year) ? 28 : d)}`
  const thisYear = Number(todayKey.slice(0, 4))
  let on = inYear(thisYear)
  if (on < todayKey) on = inYear(thisYear + 1)
  return { on, inDays: between(todayKey, on), years: Number(on.slice(0, 4)) - y }
}

// "3/14", "3/14/1985" or "1985-03-14" -> { birthday, birthday_has_year }.
// Blank clears it. Throws in plain words.
export function parseBirthday(text, todayKey = chicagoDateKey()) {
  const s = String(text || '').trim()
  if (!s) return { birthday: null, birthday_has_year: true }
  const us = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/.exec(s)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  const p = iso ? { y: +iso[1], m: +iso[2], d: +iso[3] } : us ? { y: us[3] ? +us[3] : null, m: +us[1], d: +us[2] } : null
  if (!p) throw new Error('Use month/day or month/day/year, like 3/14 or 3/14/1985')
  const year = p.y ?? NO_YEAR
  const t = new Date(Date.UTC(year, p.m - 1, p.d))
  if (t.getUTCMonth() !== p.m - 1 || t.getUTCDate() !== p.d) throw new Error("That date isn't on the calendar")
  const birthday = `${year}-${pad(p.m)}-${pad(p.d)}`
  if (p.y != null && (p.y < 1905 || birthday > todayKey)) throw new Error('Check the year')
  return { birthday, birthday_has_year: p.y != null }
}

// What the birthday box shows: "3/14/1985", or "3/14" with no year.
export function birthdayText(row) {
  const key = dayOnly(row?.birthday)
  if (!key) return ''
  const [y, m, d] = key.split('-').map(Number)
  return row.birthday_has_year === false ? `${m}/${d}` : `${m}/${d}/${y}`
}

// Every read an occasion needs. db: a Supabase client; fetchAll: the app's or
// the edge functions' (both take a query factory). contactId: one person only.
// Birthdays settle on their own: before 0103 anniversaries still show.
export async function loadOccasionSources(db, fetchAll, contactId = null) {
  const only = (q, col) => (contactId ? q.eq(col, contactId) : q)
  const WHO = 'contact:contacts(name, business_id, last_touch_at)'
  const [closings, properties, loans, extras] = await Promise.all([
    fetchAll(() => only(db
      .from('contacts').select('id, name, business_id, last_touch_at, closing:raw->>customCAClosingDate').eq('business_id', 'bay').not('raw->>customCAClosingDate', 'is', null).order('id'), 'id')),
    fetchAll(() => only(db
      .from('past_client_property').select(`contact_id, recording_date, ${WHO}`).not('recording_date', 'is', null).order('contact_id'), 'contact_id')),
    fetchAll(() => only(db
      .from('loans').select(`id, contact_id, funded_on, ${WHO}`).eq('business_id', 'bay').not('contact_id', 'is', null).not('funded_on', 'is', null).order('id'), 'contact_id')),
    fetchAll(() => only(db
      .from('contact_extras').select(`contact_id, birthday, birthday_has_year, ${WHO}`).not('birthday', 'is', null).order('contact_id'), 'contact_id')).catch(() => null),
  ])
  return { closings, properties, loans, extras: extras || [], birthdaysReady: extras != null }
}

// Sources -> Map(contactId -> { id, name, lastTouchAt, closedOn, birthday }).
export function peopleFrom({ closings, properties, loans, extras } = {}) {
  const map = new Map()
  const person = (id, c) => {
    if (!id || !c || (c.business_id && c.business_id !== 'bay')) return null
    if (!map.has(id)) map.set(id, { id, name: c.name || '(no name)', lastTouchAt: c.last_touch_at || null, closedOn: null, birthday: null })
    return map.get(id)
  }
  // A date near the one we have is the same closing; keep the first source's.
  const closed = (p, value) => {
    const key = dayOnly(value)
    if (!p || !key) return
    if (!p.closedOn || between(p.closedOn, key) > SAME_CLOSING_DAYS) p.closedOn = key
  }
  for (const r of closings || []) closed(person(r.id, r), r.closing)
  for (const r of properties || []) closed(person(r.contact_id, r.contact), r.recording_date)
  for (const r of loans || []) closed(person(r.contact_id, r.contact), r.funded_on)
  for (const r of extras || []) {
    const p = person(r.contact_id, r.contact)
    if (p && dayOnly(r.birthday)) p.birthday = { birthday: dayOnly(r.birthday), birthday_has_year: r.birthday_has_year !== false }
  }
  return map
}

// Occasions from today through `days`, soonest first, then by name.
// -> [{ key, contactId, name, kind: 'birthday' | 'anniversary', on, inDays, years, handled }]
// years: the age or years since closing (null for a birthday with no year).
// handled: it's today and the person was already reached today.
export function upcomingOccasions(sources, { now = Date.now(), days = WEEK_DAYS } = {}) {
  const today = chicagoDateKey(now)
  const out = []
  for (const p of peopleFrom(sources).values()) {
    const touchedToday = !!p.lastTouchAt && chicagoDateKey(new Date(p.lastTouchAt).getTime()) === today
    const add = (kind, base, hasYear) => {
      const n = nextOccurrence(base, today)
      if (!n || n.inDays > days) return
      if (kind === 'anniversary' && n.years < 1) return
      out.push({ key: `${kind}:${p.id}`, contactId: p.id, name: p.name, kind, on: n.on, inDays: n.inDays, years: hasYear ? n.years : null, handled: n.inDays === 0 && touchedToday })
    }
    if (p.birthday) add('birthday', p.birthday.birthday, p.birthday.birthday_has_year)
    if (p.closedOn) add('anniversary', p.closedOn, true)
  }
  return out.sort((a, b) => a.inDays - b.inDays || Number(a.handled) - Number(b.handled) || a.name.localeCompare(b.name))
}

// The briefing: today's, and on Friday the weekend's too (no weekend email).
export function briefingOccasions(sources, now = Date.now()) {
  return upcomingOccasions(sources, { now, days: chicagoParts(now).weekday === 5 ? 2 : 0 })
}

// "today", "tomorrow", "Fri" within the week, else "Jan 4".
export function whenLabel(o) {
  if (o.inDays === 0) return 'today'
  if (o.inDays === 1) return 'tomorrow'
  const opts = o.inDays < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts }).format(new Date(utc(o.on)))
}

const yearsText = (n) => `${n} ${n === 1 ? 'year' : 'years'}`

// "turns 41" / "1 year since closing" / '' (birthday with no year).
export const occasionDetail = (o) => (o.kind === 'anniversary' ? `${yearsText(o.years)} since closing` : o.years ? `turns ${o.years}` : '')

// The record page chip: "Birthday in 3 days", "1 year since closing today".
export function chipText(o) {
  const when = o.inDays === 0 ? 'today' : o.inDays === 1 ? 'tomorrow' : `in ${o.inDays} days`
  return o.kind === 'birthday' ? `Birthday ${when}` : `${yearsText(o.years)} since closing ${when}`
}
