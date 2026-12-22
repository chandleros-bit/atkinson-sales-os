import { describe, it, expect } from 'vitest'
import { GROUPS, SAVED_LISTS, queueItems, visibleQueue, inList, groupOf, doneKey, isFileDoneKey } from './todayQueue'
import { itemKey } from './workNext'

// Thu 2026-12-10 10:00 local.
const NOW = new Date('2026-12-10T10:00:00').getTime()
const day = (d, t = '09:00:00') => new Date(`${d}T${t}`).getTime()
const iso = (d, t) => new Date(day(d, t)).toISOString()

// Shapes as workLists() returns them: Up Next rows are v_lead_signals rows
// plus { bucket, reasons }; dial / theme items are { id, book, row, calls,
// kind, step, dueAt, label, hint, theme? }; files carry their own key.
const lists = [
  {
    key: 'calls',
    items: [
      { id: 'r1', bucket: 'reached_out', reasons: ['reached_out'], business_id: 'bay', name: 'Rita Reply', phone: '1', last_inbound_at: iso('2026-12-10', '08:00:00') },
      { id: 'o1', bucket: 'overdue', reasons: ['overdue'], business_id: 'bay', name: 'Omar Overdue', phone: '1', open_task_count: 1, oldest_open_due_at: iso('2026-12-07', '12:00:00') },
      { id: 'o2', bucket: 'overdue', reasons: ['overdue'], business_id: 'mpg', name: 'Olga Older', phone: '1', open_task_count: 1, oldest_open_due_at: iso('2026-12-03', '12:00:00') },
      { id: 't1', book: 'bay', calls: 2, kind: 'loan_status', theme: 'loan_status', step: null, dueAt: day('2026-12-10', '09:00:00'), label: 'Loan status', hint: null, row: { id: 't1', name: 'Theo Theme', phone: '1' } },
      { id: 'a1', book: 'bay', calls: 1, kind: 'attempt', step: 2, dueAt: day('2026-12-10', '08:00:00'), label: 'Attempt 2', hint: null, row: { id: 'a1', name: 'Ann Attempt', phone: '1', crm_created_at: iso('2026-12-09', '08:00:00') } },
      { id: 'a0', book: 'bay', calls: 2, kind: 'attempt', step: 3, dueAt: day('2026-12-08'), label: 'Attempt 3', hint: 'try afternoon', row: { id: 'a0', name: 'Al Late', phone: '1' } },
    ],
  },
  { key: 'files', items: [{ key: 'estimate:f1', kind: 'estimate', book: 'bay', contactId: 'f1', name: 'Fay File', title: 'Work estimate', why: 'Working 3 days', late: false, since: iso('2026-12-07', '09:00:00') }] },
  { key: 'partners', items: [] },
]
const drafts = [{ id: 'd1', business_id: 'bay', bot: 'crm', draft_type: 'email', contact_id: 'h1', to_name: 'Hank Handoff', created_at: iso('2026-12-10', '07:00:00') }]
const picks = [{ id: 'p1', contact_id: 'pc1', created_at: iso('2026-12-10', '06:00:00'), ai_note: { headline: 'Rate drop could save $210/mo' }, contacts: { id: 'pc1', name: 'Paula Past', phone: '1' } }]
// quietDeals() rows, with name and phone merged in by the caller.
const quiet = [{ contactId: 'q1', biz: 'bay', stage: 'Disclosed', daysSinceTouch: 6, limit: 3, over: 3, name: 'Quinn Quiet', phone: '1' }]
const replies = [{ id: 'm1', contact_id: 'e1', business_id: 'bay', name: 'Eve Email', email: 'e@x.co', at: iso('2026-12-10', '09:00:00') }]

const all = (extra = {}) => queueItems({ lists, drafts, picks, quiet, replies: [], now: NOW, ...extra })

describe('groups and order', () => {
  it('has the four groups in order', () => {
    expect(GROUPS.map((g) => g.label)).toEqual(['Handed to you', 'Replied to you', 'Overdue', 'Due today'])
  })
  it('orders hand-offs, replies, overdue (most overdue first), then due today (theme first, then earliest due)', () => {
    const v = visibleQueue(all(), { now: NOW })
    expect(v.map((i) => `${i.group}:${i.name}`)).toEqual([
      'handed:Hank Handoff',
      'replied:Rita Reply',
      'overdue:Olga Older',
      'overdue:Omar Overdue',
      'overdue:Al Late',
      'today:Theo Theme',
      'today:Ann Attempt',
      'today:Fay File',
      'today:Paula Past',
    ])
  })
  it('marks urgent arrivals and call attempts', () => {
    const v = visibleQueue(all(), { now: NOW })
    expect(v.find((i) => i.name === 'Hank Handoff').urgent).toBe(true)
    expect(v.find((i) => i.name === 'Ann Attempt')).toMatchObject({ kind: 'call', cadence: true, attempt: 2 })
  })
  it('says why in plain words', () => {
    const v = visibleQueue(all(), { now: NOW })
    expect(v.find((i) => i.name === 'Hank Handoff').why).toBe('CRM drafted email')
    expect(v.find((i) => i.name === 'Rita Reply').why).toBe('Called you 2h ago, no callback')
    expect(v.find((i) => i.name === 'Al Late').why).toBe('Attempt 3 · try afternoon')
    expect(v.find((i) => i.name === 'Fay File').why).toBe('Work estimate · Working 3 days')
    expect(v.find((i) => i.name === 'Paula Past').why).toBe('Rate drop could save $210/mo')
  })
  it('groupOf returns the label', () => {
    expect(groupOf('overdue').label).toBe('Overdue')
  })
  it('keys calls and files the way Workbench does (itemKey)', () => {
    const items = all()
    for (const src of [...lists[0].items, ...lists[1].items]) {
      expect(items.some((i) => i.key === itemKey(src))).toBe(true)
    }
  })
  it('puts email replies in Replied to you', () => {
    const v = visibleQueue(all({ replies }), { now: NOW })
    expect(v.find((i) => i.name === 'Eve Email')).toMatchObject({ kind: 'reply', group: 'replied', email: 'e@x.co', key: 'reply:m1' })
  })
})

describe('one row per contact: the higher group wins', () => {
  it('a reached-out Up Next row beats the same contact due today on the cadence', () => {
    // workLists() drops Up Next rows already on the dial list, so the caller
    // passes the Up Next rows as queue too.
    const queue = [{ id: 'a1', bucket: 'reached_out', reasons: ['reached_out'], business_id: 'bay', name: 'Ann Attempt', phone: '1', last_inbound_at: iso('2026-12-10', '09:30:00') }]
    const v = visibleQueue(all({ queue }), { now: NOW })
    const ann = v.filter((i) => i.contactId === 'a1')
    expect(ann).toHaveLength(1)
    expect(ann[0]).toMatchObject({ group: 'replied', urgent: true, key: 'contact:a1', cadence: true, attempt: 2 })
    expect(ann[0].why).toBe('Called you 30m ago, no callback')
    expect(ann[0].dial).toBe(lists[0].items.find((i) => i.id === 'a1'))
  })
  it('an overdue Up Next row beats the same contact on the theme list', () => {
    const queue = [{ id: 't1', bucket: 'overdue', reasons: ['overdue'], business_id: 'bay', name: 'Theo Theme', phone: '1', open_task_count: 1, oldest_open_due_at: iso('2026-12-09', '12:00:00') }]
    const v = visibleQueue(all({ queue }), { now: NOW })
    expect(v.filter((i) => i.contactId === 't1').map((i) => i.group)).toEqual(['overdue'])
    expect(visibleQueue(all({ queue }), { list: 'theme', now: NOW }).map((i) => `${i.group}:${i.name}`)).toEqual(['overdue:Theo Theme'])
  })
  it('a promoted row with no dial item has no cadence', () => {
    const queue = [{ id: 'n1', bucket: 'reached_out', reasons: ['reached_out'], business_id: 'bay', name: 'Nia New', phone: '1', last_inbound_at: iso('2026-12-10', '09:00:00') }]
    const nia = all({ queue }).find((i) => i.contactId === 'n1')
    expect(nia.group).toBe('replied')
    expect(nia.cadence).toBeFalsy()
    expect(nia.theme).toBeFalsy()
    expect(nia.dial).toBeUndefined()
  })
  it('a past-client pick for a contact already on the queue as a call is dropped', () => {
    const p2 = { id: 'p2', contact_id: 'a1', created_at: iso('2026-12-10', '06:00:00'), contacts: { id: 'a1', name: 'Ann Attempt', phone: '1' } }
    const items = all({ picks: [...picks, p2] })
    expect(items.filter((i) => i.contactId === 'a1').map((i) => i.key)).toEqual(['contact:a1'])
    expect(items.some((i) => i.key === 'pick:p1')).toBe(true)
  })
  it('an email reply stays next to the same contact\'s call row', () => {
    const items = all({ replies: [{ ...replies[0], contact_id: 'r1' }] })
    expect(items.filter((i) => i.contactId === 'r1').map((i) => i.key)).toEqual(['reply:m1', 'contact:r1'])
  })
  it('only reached-out and overdue Up Next rows are promoted', () => {
    const queue = [{ id: 'z1', bucket: 'quiet', reasons: ['quiet'], business_id: 'bay', name: 'Zed Quiet', phone: '1' }]
    expect(all({ queue }).some((i) => i.contactId === 'z1')).toBe(false)
  })
})

describe('stage', () => {
  it('every call item carries a top-level stage', () => {
    const L = [{ key: 'calls', items: [
      { ...lists[0].items[1], stage: 'Pre-approved' },
      { ...lists[0].items[4], row: { ...lists[0].items[4].row, stage: 'New Lead' } },
    ] }]
    const items = queueItems({ lists: L, picks, quiet, now: NOW })
    const by = (id) => items.find((i) => i.contactId === id)
    expect(by('o1').stage).toBe('Pre-approved')
    expect(by('a1').stage).toBe('New Lead')
    expect(by('q1').stage).toBe('Disclosed')
    expect(by('pc1').stage).toBeNull()
  })
})

describe('bad numbers', () => {
  it('drops calls to flagged contacts; hand-offs, replies and files stay', () => {
    const badNumbers = new Set(['o1', 'a1', 't1', 'pc1', 'q1', 'h1', 'f1', 'e1'])
    const items = all({ replies, badNumbers })
    expect(items.filter((i) => i.kind === 'call').map((i) => i.contactId).sort()).toEqual(['a0', 'o2', 'r1'])
    expect(items.map((i) => i.key)).toEqual(expect.arrayContaining(['draft:d1', 'reply:m1', 'estimate:f1']))
    expect(visibleQueue(items, { list: 'quiet', now: NOW })).toEqual([])
  })
  it('drops flagged partners too', () => {
    const partnerLists = [lists[0], lists[1], { key: 'partners', items: [{ id: 'pr1', book: 'bay', calls: 0, kind: 'new_realtor', theme: 'new_realtor', step: null, dueAt: day('2026-12-10'), label: 'New realtor', row: { id: 'pr1', name: 'Pat Partner', phone: '1' } }] }]
    expect(queueItems({ lists: partnerLists, now: NOW }).some((i) => i.contactId === 'pr1')).toBe(true)
    expect(queueItems({ lists: partnerLists, badNumbers: new Set(['pr1']), now: NOW }).some((i) => i.contactId === 'pr1')).toBe(false)
  })
})

describe('snoozes and done', () => {
  it('hides snoozed and done items and carries the snooze count', () => {
    const snoozes = [
      { item_key: 'contact:o1', until: new Date(NOW + 3600_000).toISOString(), count: 1 },
      { item_key: 'contact:o2', until: new Date(NOW - 3600_000).toISOString(), count: 3 },
    ]
    const v = visibleQueue(all(), { snoozes, done: new Set(['estimate:f1']), now: NOW })
    expect(v.some((i) => i.key === 'contact:o1')).toBe(false)
    expect(v.some((i) => i.key === 'estimate:f1')).toBe(false)
    expect(v.find((i) => i.key === 'contact:o2').snoozeCount).toBe(3)
  })
})

describe('saved lists', () => {
  const only = (list) => visibleQueue(all(), { list, now: NOW }).map((i) => i.name)
  it('lists the nine filters', () => {
    expect(SAVED_LISTS.map((l) => l.key)).toEqual(['calls', 'files', 'partners', 'theme', 'quiet', 'past_clients', 'drafts', 'credit_repair', 'waiting'])
  })
  it('filters keep the group order', () => {
    expect(only('files')).toEqual(['Fay File'])
    expect(only('theme')).toEqual(['Theo Theme'])
    expect(only('drafts')).toEqual(['Hank Handoff'])
    expect(only('past_clients')).toEqual(['Paula Past'])
    expect(only('partners')).toEqual([])
    expect(only('calls')).toEqual(['Rita Reply', 'Olga Older', 'Omar Overdue', 'Al Late', 'Theo Theme', 'Ann Attempt'])
  })
  it('Going quiet shows quiet deals, which the main queue leaves out', () => {
    expect(only('quiet')).toEqual(['Quinn Quiet'])
    expect(only(null)).not.toContain('Quinn Quiet')
  })
})

describe('order details', () => {
  it('orders several quiet deals by days over, most first', () => {
    const q = [
      { ...quiet[0], contactId: 'q1', name: 'One Over', over: 1 },
      { ...quiet[0], contactId: 'q5', name: 'Five Over', over: 5 },
      { ...quiet[0], contactId: 'q3', name: 'Three Over', over: 3 },
    ]
    const v = visibleQueue(queueItems({ quiet: q, now: NOW }), { list: 'quiet', now: NOW })
    expect(v.map((i) => i.name)).toEqual(['Five Over', 'Three Over', 'One Over'])
  })
  it('puts rows with no time, or an unreadable one, last in their group', () => {
    const files = [
      { key: 'custom:x1', kind: 'custom', book: 'bay', contactId: null, name: 'No Date', title: 'Call back', why: '', late: true, since: null },
      { key: 'custom:x2', kind: 'custom', book: 'bay', contactId: null, name: 'Bad Date', title: 'Call back', why: '', late: true, since: 'not a date', dueOn: 'garbage' },
      { key: 'custom:x3', kind: 'custom', book: 'bay', contactId: null, name: 'Has Date', title: 'Call back', why: '', late: true, since: iso('2026-12-01', '09:00:00') },
    ]
    const items = queueItems({ lists: [{ key: 'files', items: files }], now: NOW })
    const bad = items.find((i) => i.name === 'Bad Date')
    expect(bad.at).toBeNull()
    expect(bad.dueAt).toBeNull()
    expect(visibleQueue(items, { now: NOW }).map((i) => i.name)).toEqual(['Has Date', 'No Date', 'Bad Date'])
  })
  it('a late file due on a date sorts among overdue calls by that day', () => {
    const late = { key: 'mpg_task:k1', kind: 'mpg_task', book: 'mpg', contactId: 'k1', name: 'Kim Task', title: 'Zoho task', why: 'Due 5 days ago', late: true, dueOn: '2026-12-05' }
    const L = [lists[0], { key: 'files', items: [late] }, lists[2]]
    const v = visibleQueue(queueItems({ lists: L, now: NOW }), { now: NOW })
    expect(v.filter((i) => i.group === 'overdue').map((i) => i.name)).toEqual(['Olga Older', 'Kim Task', 'Omar Overdue', 'Al Late'])
  })
  it('in Due today a theme item comes first even when due later', () => {
    const theme = { ...lists[0].items[3], dueAt: day('2026-12-10', '17:00:00') }
    const v = visibleQueue(queueItems({ lists: [{ key: 'calls', items: [lists[0].items[4], theme] }], now: NOW }), { now: NOW })
    expect(v.map((i) => i.name)).toEqual(['Theo Theme', 'Ann Attempt'])
  })
  it('a promoted row whose dial item is on Partners shows under Partners, not Calls', () => {
    const partner = { id: 'pr1', book: 'bay', calls: 0, kind: 'new_realtor', theme: 'new_realtor', step: null, dueAt: day('2026-12-10'), label: 'New realtor', row: { id: 'pr1', name: 'Pat Partner', phone: '1' } }
    const L = [lists[0], lists[1], { key: 'partners', items: [partner] }]
    const queue = [{ id: 'pr1', bucket: 'reached_out', reasons: ['reached_out'], business_id: 'bay', name: 'Pat Partner', phone: '1', last_inbound_at: iso('2026-12-10', '09:00:00') }]
    const items = queueItems({ lists: L, queue, now: NOW })
    expect(visibleQueue(items, { list: 'partners', now: NOW }).map((i) => `${i.group}:${i.name}`)).toEqual(['replied:Pat Partner'])
    expect(visibleQueue(items, { list: 'calls', now: NOW }).map((i) => i.name)).not.toContain('Pat Partner')
  })
})

describe('inputs', () => {
  it('leaves its inputs as they were', () => {
    const args = { lists, queue: [{ id: 'a1', bucket: 'reached_out', business_id: 'bay', name: 'Ann', last_inbound_at: iso('2026-12-10', '09:30:00') }], drafts, replies, picks, quiet, now: NOW }
    const before = structuredClone(args)
    const items = queueItems(args)
    const snoozes = [{ item_key: 'contact:o1', until: new Date(NOW + 3600_000).toISOString(), count: 1 }]
    const snBefore = structuredClone(snoozes)
    const itemsBefore = items.map((i) => i.key)
    visibleQueue(items, { snoozes, now: NOW })
    expect(args).toEqual(before)
    expect(snoozes).toEqual(snBefore)
    expect(items.map((i) => i.key)).toEqual(itemsBefore)
  })
  it('takes null for any list', () => {
    expect(queueItems({ lists: null, queue: null, drafts: null, replies: null, picks: null, quiet: null, badNumbers: null, now: NOW })).toEqual([])
    expect(queueItems({ lists: [{ key: 'calls', items: null }], now: NOW })).toEqual([])
    expect(visibleQueue(all(), { snoozes: null, done: null, now: NOW }).length).toBeGreaterThan(0)
  })
})

describe('bad numbers keep people who just called in', () => {
  it('keeps a reached-out row, drops the same flag elsewhere', () => {
    const queue = [{ id: 'a1', bucket: 'reached_out', reasons: ['reached_out'], business_id: 'bay', name: 'Ann Attempt', phone: '1', last_inbound_at: iso('2026-12-10', '09:30:00') }]
    const items = all({ queue, badNumbers: new Set(['r1', 'a1', 'o1']) })
    expect(items.find((i) => i.contactId === 'r1')).toMatchObject({ group: 'replied' })
    expect(items.find((i) => i.contactId === 'a1')).toMatchObject({ group: 'replied' })
    expect(items.some((i) => i.contactId === 'o1')).toBe(false)
  })
})

describe('done marks are per try', () => {
  const attempt = (step, dueAt) => queueItems({ lists: [{ key: 'calls', items: [{ id: 'a1', book: 'bay', calls: step - 1, kind: 'attempt', step, dueAt, label: `Attempt ${step}`, row: { id: 'a1', name: 'Ann', phone: '1' } }] }], now: NOW })[0]
  it('a call done at attempt 1 comes back as attempt 2', () => {
    const one = attempt(1, day('2026-12-10', '08:00:00'))
    const two = attempt(2, day('2026-12-10', '11:00:00'))
    expect(one.key).toBe(two.key)
    expect(doneKey(one)).not.toBe(doneKey(two))
    const done = new Set([doneKey(one)])
    expect(visibleQueue([one], { done, now: NOW })).toEqual([])
    expect(visibleQueue([two], { done, now: NOW }).map((i) => i.key)).toEqual(['contact:a1'])
  })
  it('a call whose try and time are unchanged stays done; files keep their own key', () => {
    const theme = all().find((i) => i.key === 'contact:t1')
    expect(visibleQueue([theme], { done: new Set([doneKey(theme)]), now: NOW })).toEqual([])
    const file = all().find((i) => i.kind === 'file')
    expect(doneKey(file)).toBe('estimate:f1')
    expect(isFileDoneKey('estimate:f1')).toBe(true)
    expect(isFileDoneKey(doneKey(theme))).toBe(false)
    expect(isFileDoneKey('draft:d1')).toBe(false)
  })
})

describe('move to Nurture is the last try on the cadence', () => {
  const mn = { id: 'm1', book: 'bay', calls: 5, kind: 'move_nurture', step: 5, dueAt: day('2026-12-09'), label: '5 attempts, move to Nurture', row: { id: 'm1', name: 'Mo Nurture', phone: '1' } }
  it('a move_nurture dial item is on the cadence at attempt 5', () => {
    const it_ = queueItems({ lists: [{ key: 'calls', items: [mn] }], now: NOW })[0]
    expect(it_).toMatchObject({ cadence: true, attempt: 5 })
  })
  it('so is a promoted Up Next row that carries it', () => {
    const up = { id: 'm1', bucket: 'overdue', reasons: ['overdue'], business_id: 'bay', name: 'Mo Nurture', phone: '1', oldest_open_due_at: iso('2026-12-08', '12:00:00') }
    const it_ = queueItems({ lists: [{ key: 'calls', items: [mn] }], queue: [up], now: NOW })[0]
    expect(it_).toMatchObject({ group: 'overdue', cadence: true, attempt: 5 })
  })
})

describe('replies in the queue', () => {
  it('a reply row carries the subject and the "emailed ..." line, and joins urgently', () => {
    const items = queueItems({ replies: [{ id: 'e1', contact_id: 'c1', business_id: 'bay', name: 'Marcus', email: 'm@x.com', at: '2026-12-10T09:00:00', subject: 'W-2s', why: 'Here they are.', sub: 'emailed 1 hour ago' }], now: NOW })
    expect(items[0]).toMatchObject({ key: 'reply:e1', kind: 'reply', group: 'replied', subject: 'W-2s', sub: 'emailed 1 hour ago', why: 'Here they are.', urgent: true })
  })
})

describe('status updates', () => {
  // Fake sample data only.
  const sd = (id, role, extra = {}) => ({
    id, bot: 'status_update', business_id: 'bay', draft_type: 'email', contact_id: 'c9', to_name: `${role} person`,
    created_at: '2026-12-15T15:00:00.000Z',
    meta: { loan_id: 'L1', milestone: 'clear_to_close', role, label: 'Clear to close', borrower: 'Pat Sample' }, ...extra,
  })
  it('shows one handed-to-you row per loan update, naming who it goes to', () => {
    const drafts = [sd('s1', 'borrower'), sd('s2', 'buyer_agent'), sd('s3', 'listing_agent'), { id: 'd7', bot: 'crm', business_id: 'bay', draft_type: 'email', created_at: '2026-12-15T15:00:00.000Z' }]
    const items = queueItems({ drafts, now: NOW })
    const rows = items.filter((i) => i.kind === 'handoff')
    expect(rows.map((i) => i.key)).toEqual(['status:L1|clear_to_close', 'draft:d7'])
    expect(rows[0]).toMatchObject({ group: 'handed', list: 'drafts', name: 'Pat Sample', contactId: 'c9', why: 'Status update ready: Clear to close · borrower, 2 agents' })
  })
  it('keeps two milestones on one loan apart', () => {
    const drafts = [sd('s1', 'borrower'), sd('s4', 'borrower', { meta: { loan_id: 'L1', milestone: 'funded', role: 'borrower', label: 'Funded', borrower: 'Pat Sample' } })]
    expect(queueItems({ drafts, now: NOW }).filter((i) => i.kind === 'handoff')).toHaveLength(2)
  })
  it('shows the week\'s partner updates as one row', () => {
    const pd = (id) => ({ id, bot: 'weekly_partner', business_id: 'bay', draft_type: 'email', to_name: `Agent ${id}`, contact_id: null, created_at: '2026-12-24T13:00:00.000Z', meta: { week: '2026-12-24' } })
    const rows = queueItems({ drafts: [pd('p1'), pd('p2'), pd('p3')], now: NOW }).filter((i) => i.kind === 'handoff')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: 'partners:2026-12-24', group: 'handed', list: 'drafts', name: 'Referral partners', why: 'Weekly partner updates: 3 ready' })
  })
})

describe('texts waiting to send', () => {
  const texts = [{ id: 't1', business_id: 'bay', contact_id: 'tx', to_phone_e164: '+17135550142', label: 'Clear to close', opened_at: null, created_at: iso('2026-12-10', '08:00:00'), contacts: { name: 'Tess Text' } }]
  it('sit in Handed to you and in the Drafts list', () => {
    const row = all({ texts }).find((i) => i.kind === 'text')
    expect(row).toMatchObject({ key: 'text:t1', group: 'handed', name: 'Tess Text', why: 'Text ready · Clear to close' })
    expect(inList(row, 'drafts')).toBe(true)
  })
  it('ask whether an opened one sent', () => {
    const row = all({ texts: [{ ...texts[0], opened_at: iso('2026-12-10', '09:00:00') }] }).find((i) => i.kind === 'text')
    expect(row.why).toBe('Text opened, did it send? · Clear to close')
  })
})
