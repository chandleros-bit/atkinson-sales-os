// Voice quick-add: turn what was said into a Workbench task.
//   "MPG send Vinay picture of shipping receipt for reimbursement, today"
//   -> { book: 'mpg', title: 'Send Vinay picture of …', dueOn: today, names: ['Vinay'] }
// Pure, no I/O. The book is the first word (MPG / Bayway); the due day is a
// day phrase anywhere (today, tomorrow, Friday, next week, Oct 30, 11/5, in
// 3 days); names are words to look up as leads. Dates are local.
import { localDateKey, followUpDate } from './crmActions'

const BOOK = /^\s*(?:(m\.?\s*p\.?\s*g\.?|empg)|(bay\s*way|bay))(?=[\s,.:;-]|$)[\s,.:;-]*/i

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const NUMBERS = { one: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }

const WEEKDAY = `(?:${DAYS.join('|')})`
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const COUNT = `(?:\\d+|${Object.keys(NUMBERS).join('|')})`
const PHRASE = [
  'today', 'tonight', 'this (?:morning|afternoon|evening)', 'end of (?:the )?day', 'eod',
  'tomorrow', 'next week', 'end of (?:the )?week',
  `(?:this |next )?${WEEKDAY}`,
  `in ${COUNT} (?:days?|weeks?)`,
  `${MONTH}\\.? \\d{1,2}(?:st|nd|rd|th)?`,
  '\\d{1,2}/\\d{1,2}',
].join('|')
// The phrase plus the words that lead into it ("due", "by", "on", a comma).
const DATE = new RegExp(`(?:[\\s,]*(?:due|by|on|for)?\\s*)\\b(${PHRASE})\\b[.,!]?`, 'gi')

const VERBS = /^(?:send|call|text|email|e-mail|ask|remind|tell|pay|message|meet|follow up with|ping)$/i
const NOT_NAMES = new Set(['the', 'a', 'an', 'my', 'his', 'her', 'him', 'them', 'me', 'us', 'back', 'about', 'and', 'for', 'to', 'i'])

function addDays(now, n) {
  const d = new Date(now)
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() + n)
  return d
}

// Days from today to the next `target` weekday (1..7: today's name means a week out).
const ahead = (today, target) => (target - today + 7) % 7 || 7

function dayFor(phrase, now) {
  const p = phrase.toLowerCase().replace(/\s+/g, ' ')
  const today = new Date(now).getDay()
  if (/^(today|tonight|this |end of (the )?day|eod)/.test(p)) return addDays(now, 0)
  if (p === 'tomorrow') return addDays(now, 1)
  if (p === 'next week') return addDays(now, ahead(today, 1))
  if (/^end of (the )?week$/.test(p)) return addDays(now, today === 5 ? 0 : today === 6 ? 6 : ahead(today, 5))
  const wd = p.match(new RegExp(`^(this |next )?(${WEEKDAY})$`))
  if (wd) {
    const n = ahead(today, DAYS.indexOf(wd[2]))
    // "next Friday" on a Thursday is the week after, not tomorrow: if the
    // plain day is still in this week (Mon..Sun), push it a week.
    const daysToSunday = (7 - today) % 7
    return addDays(now, wd[1] === 'next ' && n <= daysToSunday ? n + 7 : n)
  }
  const inN = p.match(/^in (\S+) (days?|weeks?)$/)
  if (inN) {
    const n = NUMBERS[inN[1]] ?? Number(inN[1])
    return addDays(now, inN[2].startsWith('week') ? n * 7 : n)
  }
  let month
  let date
  const md = p.match(/^([a-z]+)\.? (\d{1,2})/)
  if (md) {
    month = MONTHS.indexOf(md[1].slice(0, 3))
    date = Number(md[2])
  } else {
    const slash = p.match(/^(\d{1,2})\/(\d{1,2})$/)
    if (!slash) return null
    month = Number(slash[1]) - 1
    date = Number(slash[2])
  }
  if (month < 0 || month > 11 || date < 1 || date > 31) return null
  const base = new Date(now)
  let d = new Date(base.getFullYear(), month, date, 12)
  if (localDateKey(d) < localDateKey(base)) d = new Date(base.getFullYear() + 1, month, date, 12)
  return d
}

function namesIn(title) {
  const words = title.split(/\s+/).map((w) => w.replace(/[^\p{L}'-]/gu, '')).filter(Boolean)
  const out = []
  const add = (w) => {
    if (w.length >= 3 && !NOT_NAMES.has(w.toLowerCase()) && !out.some((o) => o.toLowerCase() === w.toLowerCase())) out.push(w)
  }
  words.forEach((w, i) => {
    if (i > 0 && VERBS.test(words[i - 1])) add(w)
    else if (i > 0 && /^\p{Lu}/u.test(w)) add(w)
  })
  return out.slice(0, 3)
}

export function parseVoiceTask(text, now = Date.now()) {
  let s = String(text ?? '').trim()
  if (!s) return { book: null, title: '', dueOn: null, names: [] }

  let book = null
  const b = s.match(BOOK)
  if (b) {
    book = b[1] ? 'mpg' : 'bay'
    s = s.slice(b[0].length)
  }

  // The last day phrase wins ("call Monday about the Friday closing, tomorrow").
  let dueOn = null
  const found = [...s.matchAll(DATE)]
  const last = found.at(-1)
  if (last) {
    const d = dayFor(last[1], now)
    if (d) {
      dueOn = localDateKey(d)
      s = `${s.slice(0, last.index)} ${s.slice(last.index + last[0].length)}`
    }
  }

  const clean = s.replace(/\s+/g, ' ').trim().replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
  const title = clean.charAt(0).toUpperCase() + clean.slice(1)
  return { book, title, dueOn, names: namesIn(title) }
}

// ---------------------------------------------------------------------------
// The record page's command box (spec 2026-12-10 record page, "Command box").
// One person, five outcomes: note, reschedule the next step, a new task,
// temperature, stage. Every command gets a one-line preview to confirm.

const TIME_RE = /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?=\W|$)|\bat\s+(\d{1,2}):(\d{2})\b/i
const pad2 = (n) => String(n).padStart(2, '0')

// "10am" -> "10:00", "3:30 pm" -> "15:30", "at 14:15" -> "14:15". Out-of-range
// clocks ("13pm", "at 25:00") are not times.
export function parseTime(text) {
  const m = String(text ?? '').match(TIME_RE)
  if (!m) return null
  if (m[4] != null) {
    const h = Number(m[4])
    if (h > 23 || Number(m[5]) > 59) return null
    // No am/pm: 1:00 to 6:59 means PM (business hours); 7 to 11 stays AM.
    return `${pad2(h >= 1 && h <= 6 ? h + 12 : h)}:${m[5]}`
  }
  const h12 = Number(m[1])
  const min = Number(m[2] || 0)
  if (h12 < 1 || h12 > 12 || min > 59) return null
  const h = (h12 % 12) + (/^p/i.test(m[3]) ? 12 : 0)
  return `${pad2(h)}:${pad2(min)}`
}
// The text with a valid time phrase removed (an invalid one is left alone).
const withoutTime = (text) => {
  const s = String(text ?? '')
  return parseTime(s) ? s.replace(TIME_RE, ' ').replace(/\s+/g, ' ').trim() : s
}

const TEMP_RE = /^(?:(?:set|mark|make)\s+(?:(?:him|her|them|it|the lead)\s+)?(?:(?:temp(?:erature)?\s+)?(?:to|as)\s+)?)?(hot|warm|cold)\.?$/i
const STAGE_RE = /^(?:move|set|change|put)\s+(?:(?:him|her|them|it|the stage|stage)\s+)?(?:to|in|into)\s+(.+?)\.?$/i
const RESCHEDULE_RE = /^(?:push|move|reschedule|bump)\s+(.+?)\s+(?:to|until|till)\s+(.+?)\.?$/i
const TASK_RE = /^(?:add (?:a )?task|new task|task|to-?do|remind me to)[:,]?\s+(.+)$/i
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

function whenLabel(dueOn, time) {
  const d = new Date(`${dueOn}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  if (!time) return d
  const [h, m] = time.split(':').map(Number)
  return `${d}, ${h % 12 || 12}:${pad2(m)} ${h >= 12 ? 'PM' : 'AM'}`
}

// A day (and maybe a time) from a phrase; a time alone means today.
function dueFrom(phrase, now) {
  const time = parseTime(phrase)
  const { dueOn } = parseVoiceTask(withoutTime(phrase), now)
  if (dueOn) return { dueOn, time }
  if (!time) return null
  // A time alone means today, unless it has already passed: then tomorrow.
  const d = new Date(now)
  const [h, m] = time.split(':').map(Number)
  if (h * 60 + m <= d.getHours() * 60 + d.getMinutes()) d.setDate(d.getDate() + 1)
  return { dueOn: localDateKey(d), time }
}

function taskCommand(rest, now, extra = {}) {
  const time = parseTime(rest)
  const p = parseVoiceTask(withoutTime(rest), now)
  const dueOn = p.dueOn || followUpDate('tomorrow', new Date(now))
  const title = cap(p.title || 'Follow up')
  return { kind: 'task', title, dueOn, time, preview: `Add task "${title}" for ${whenLabel(dueOn, time)}. Confirm?`, ...extra }
}

// opts: { now, nextTask: { id, title } | null, targets: [{ key, label }], limited }
// targets is moveTargets(biz) from recordState (no Lost: it needs a reason).
// limited (the assistant): notes and tasks only.
export function parseRecordCommand(text, { now = Date.now(), nextTask = null, targets = [], limited = false } = {}) {
  const s = String(text ?? '').trim()
  const note = { kind: 'note', body: s }
  if (!s) return note

  const task = s.match(TASK_RE)
  if (task) return taskCommand(task[1], now)

  if (!limited) {
    const temp = s.match(TEMP_RE)
    if (temp) {
      const t = temp[1].toLowerCase()
      return { kind: 'temperature', temperature: t, preview: `Set temperature to ${cap(t)}. Confirm?` }
    }
    const stage = s.match(STAGE_RE)
    if (stage) {
      const want = norm(stage[1])
      const hits = want ? targets.filter((t) => t.key !== 'lost' && (norm(t.label) === want || norm(t.key) === want)) : []
      // Exactly one stage, or it is not a stage command (ambiguous names fall to a note).
      if (hits.length === 1) return { kind: 'stage', target: hits[0].key, label: hits[0].label, preview: `Move to ${hits[0].label}. Confirm?` }
    }
    const re = s.match(RESCHEDULE_RE)
    const due = re && dueFrom(re[2], now)
    if (due) {
      if (!nextTask) return taskCommand(`${re[1]} ${re[2]}`, now)
      return {
        kind: 'reschedule', taskId: nextTask.id, title: nextTask.title, dueOn: due.dueOn, time: due.time,
        preview: `Move "${nextTask.title}" to ${whenLabel(due.dueOn, due.time)}. Confirm?`,
      }
    }
  }

  // "Call him Friday about the appraisal": a task, unless he says it's a note.
  const firstWord = s.split(/\s+/)[0]
  if (VERBS.test(firstWord) && parseVoiceTask(withoutTime(s), now).dueOn) return taskCommand(s, now, { ambiguous: true })
  return note
}
