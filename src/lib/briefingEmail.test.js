import { describe, it, expect } from 'vitest'
import { renderOwnerBriefing, renderAssistantBriefing } from './briefingEmail'

const model = (o = {}) => ({
  dateLabel: 'Tue Nov 3',
  numbers: {
    goals: [{ id: 'calls', label: 'Calls', value: 40, target: 100, status: 'behind', unit: 'count', needPerDay: 4 }],
    forecast: { expected: 12400, funded: 5000, weighted: 7400, mpgAccounts: 1.5, mpgExpected: null },
    scorecard: { calls: 12, connects: 3, texts: 4, applications: 1 },
  },
  today: { meetings: [{ time: '2026-11-03T16:00:00.000Z', title: 'Deli <review>', book: 'mpg' }], closings: { count: 0, top: [] } },
  callFirst: {
    replied: { count: 7, top: Array.from({ length: 5 }, (_, i) => ({ name: `R${i}`, detail: 'Called back' })) },
    newLeads: { count: 0, top: [] },
    cadence: { bay: 6, mpg: 2 },
    overdue: { count: 0, top: [] },
    hotCold: { count: 0, top: [] },
  },
  slipping: { quietApps: { count: 0, top: [] }, docsAging: { count: 0, top: [] }, statementsLate: { count: 0, top: [] }, syncProblems: [] },
  callFirstCount: 7,
  nothingSlipping: true,
  ...o,
})

describe('renderOwnerBriefing', () => {
  it('shows the Lock Watch market note under Today', () => {
    const market = { lines: ['The 10-year yield fell to 4.1% on Friday.', 'Jobs data is Thursday.'], source: { title: 'CNBC', url: 'https://cnbc.com/x' } }
    const { text, html } = renderOwnerBriefing(model({ market }), { appUrl: 'https://x.app' })
    expect(text).toContain('Market (Lock Watch)\n- The 10-year yield fell to 4.1% on Friday.\n- Jobs data is Thursday.\n  Source: https://cnbc.com/x')
    expect(html).toContain('Market (Lock Watch)')
    expect(html).toContain('href="https://cnbc.com/x"')
    expect(renderOwnerBriefing(model(), { appUrl: 'https://x.app' }).text).not.toContain('Market (Lock Watch)')
  })

  it("shows yesterday's wrap near the top, and nothing without one", () => {
    const lastWrap = { rolled: 3, first: ['Nina Ford', 'Luis Park', 'Kayla Moss'], gap: 1980 }
    const { text, html } = renderOwnerBriefing(model({ lastWrap }), { appUrl: 'https://x.app' })
    expect(text).toContain("Yesterday's wrap\n- 3 rolled over from yesterday and go first today: Nina Ford, Luis Park, Kayla Moss.\n- Bayway gap to goal at close: $1,980.\n  https://x.app/workbench")
    expect(html).toContain("Yesterday's wrap</a>: 3 rolled over")
    expect(html).toContain('href="https://x.app/workbench"')
    const done = renderOwnerBriefing(model({ lastWrap: { rolled: 0, first: [], gap: -50 } }), { appUrl: 'https://x.app' })
    expect(done.text).toContain('- Everything got done yesterday.\n- Bayway goal covered at close.')
    expect(renderOwnerBriefing(model(), { appUrl: 'https://x.app' }).text).not.toContain("Yesterday's wrap")
  })

  it('shows partners due today and the weekly focus', () => {
    const partnersDue = { count: 2, top: [
      { name: 'Laura Hughes', detail: 'Invite: invite to AI follow-up on Dec 10' },
      { name: 'Sam Lee', detail: 'Book a one-to-one: attended AI follow-up on Nov 12' },
    ] }
    const focus = { title: 'Book 3 applications', done: 1, total: 3 }
    const { text, html } = renderOwnerBriefing(model({ partnersDue, focus }), { appUrl: 'https://x.app' })
    expect(text).toContain('Partners due today (2)')
    expect(text).toContain("This week's focus: Book 3 applications (1 of 3 done)")
    expect(html).toContain('Partners due today (2)')
    expect(html).toContain('href="https://x.app/people/partners"')
    expect(html).toContain('Book 3 applications (1 of 3 done)')
    const empty = renderOwnerBriefing(model(), { appUrl: 'https://x.app' })
    expect(empty.text).not.toContain('Partners due today')
    expect(empty.text).not.toContain("This week's focus")
  })

  it('lists past clients to call with their headline and signals, and links to Opportunities', () => {
    const pastClients = { count: 2, top: [
      { name: 'Maria Lopez', detail: 'Rate looks high and equity has grown', reasons: ['RATE_GAP_HIGH', 'EQUITY_100K'] },
      { name: 'Sam Ortiz', detail: 'Past client due for a check-in', reasons: [] },
    ] }
    const { text, html } = renderOwnerBriefing(model({ pastClients }), { appUrl: 'https://x.app' })
    expect(text).toContain('Past clients to call (2)')
    expect(text).toContain('Maria Lopez')
    expect(html).toContain('Past clients to call (2)')
    expect(html).toContain('rate gap 1+ pt, equity $100k+')
    expect(html).toContain('Check-in')
    expect(html).toContain('href="https://x.app/bayway/opportunities"')
  })
  it('leaves the past-client section out when there are no picks', () => {
    const { text, html } = renderOwnerBriefing(model(), { appUrl: 'https://x.app' })
    expect(text).not.toContain('Past clients to call')
    expect(html).not.toContain('Past clients to call')
  })
  it('subject carries the date, call-first count and forecast', () => {
    const { subject } = renderOwnerBriefing(model(), { appUrl: 'https://x.app' })
    expect(subject).toBe('Briefing | Tue Nov 3 | 7 to call first | $12,400 forecast')
    // ASCII only: denomailer mis-encodes non-ASCII subjects (raw =?utf-8?Q?…?= in Outlook).
    expect(/^[ -~]*$/.test(subject)).toBe(true)
  })
  it('shows top five plus the count and a link', () => {
    const { text, html } = renderOwnerBriefing(model(), { appUrl: 'https://x.app' })
    expect(text).toContain('They reached out (7)')
    expect(text).toContain('R4')
    expect(text).toContain('+2 more')
    expect(html).toContain('href="https://x.app/workbench"')
  })
  it('says nothing is slipping on a quiet day and escapes HTML', () => {
    const { text, html } = renderOwnerBriefing(model(), { appUrl: 'https://x.app' })
    expect(text).toContain('Nothing slipping today.')
    expect(html).toContain('Deli &lt;review&gt;')
    expect(html).not.toContain('Deli <review>')
  })
  it('shows a behind goal with its per-day need', () => {
    expect(renderOwnerBriefing(model(), { appUrl: 'https://x.app' }).text).toContain('Calls 40 / 100 | behind | need 4 per business day')
  })
  it('labels the scorecard Yesterday by default and by weekday on Mondays', () => {
    expect(renderOwnerBriefing(model(), { appUrl: 'https://x.app' }).text).toContain('Yesterday: 12 calls | 3 connects | 1 new applications | 4 texts')
    const m = model()
    m.numbers.scorecard = { ...m.numbers.scorecard, label: 'Friday' }
    expect(renderOwnerBriefing(m, { appUrl: 'https://x.app' }).text).toContain('Friday: 12 calls')
  })
  it('formats a 16:00Z meeting as 10:00 AM Chicago in November', () => {
    const { text } = renderOwnerBriefing(model(), { appUrl: 'https://x.app' })
    expect(text).toContain('10:00 AM | Deli <review> (MPG)')
  })
  it('keeps the body ASCII-safe: no special separators in text, entities in HTML', () => {
    const m = model()
    m.callFirst.replied.top[0] = { name: 'José Núñez', detail: 'Called back' }
    const { text, html } = renderOwnerBriefing(m, { appUrl: 'https://x.app' })
    expect(text).not.toMatch(/[·—\u202f]/)
    expect(text).toContain('José Núñez - Called back')
    expect(/^[\t\n\r\x20-\x7e]*$/.test(html)).toBe(true)
    expect(html).toContain('Jos&#233; N&#250;&#241;ez')
  })
  it('writes closing dates like Nov 6', () => {
    const m = model()
    m.today.closings = { count: 1, top: [{ name: 'Pat Lee', date: '2026-11-06' }] }
    expect(renderOwnerBriefing(m, { appUrl: 'https://x.app' }).text).toContain('Pat Lee Nov 6')
  })
})

const amodel = (o = {}) => ({
  dateLabel: 'Wed Nov 4',
  closing: { count: 1, top: [{ name: 'Pat Lee', date: '2026-11-06', title: 'Lone Star Title', docs: ['W2'], buyerAgent: { name: 'Jo Ray', phone: '7135550100' }, sellerAgent: null }] },
  disclosures: { count: 2, top: [{ name: 'Due Dan', dueBy: '2026-11-04', due: true }, { name: 'Fresh Fran', dueBy: '2026-11-06', due: false }] },
  missingDocs: { count: 1, top: [{ name: 'Old Olga', docs: ['W2', 'Bank'], days: 10, chase: true }] },
  newApps: { count: 0, top: [] },
  waiting: { count: 0, top: [] },
  closingCount: 1,
  chaseCount: 1,
  quiet: false,
  ...o,
})

describe('renderAssistantBriefing', () => {
  it('subject carries the date, closings and docs to chase, ASCII only', () => {
    const { subject } = renderAssistantBriefing(amodel(), { appUrl: 'https://x.app' })
    expect(subject).toBe('Bayway files | Wed Nov 4 | 1 closing this week | 1 doc to chase')
    expect(/^[ -~]*$/.test(subject)).toBe(true)
  })
  it('pluralizes the subject counts', () => {
    const { subject } = renderAssistantBriefing(amodel({ closingCount: 2, chaseCount: 5 }), { appUrl: 'https://x.app' })
    expect(subject).toBe('Bayway files | Wed Nov 4 | 2 closing this week | 5 docs to chase')
  })
  it('shows closings with title, agents and docs; disclosures before missing docs', () => {
    const { text } = renderAssistantBriefing(amodel(), { appUrl: 'https://x.app' })
    expect(text).toContain('Pat Lee - closes Nov 6 | Title: Lone Star Title | Buyer agent: Jo Ray 7135550100 | Docs: W2')
    expect(text).toContain('Due Dan - disclose by Nov 4 (DUE)')
    expect(text).toContain('Fresh Fran - disclose by Nov 6')
    expect(text).toContain('Old Olga - W2, Bank - 10 days - CHASE TODAY')
    expect(text.indexOf('Disclosures due')).toBeLessThan(text.indexOf('Missing docs'))
    expect(text).not.toContain('New applications')
  })
  it('marks due rows red in HTML and keeps HTML ASCII', () => {
    const { html } = renderAssistantBriefing(amodel(), { appUrl: 'https://x.app' })
    expect(html).toMatch(/<tr style="color:#b42318">(?:(?!<\/tr>).)*Due Dan(?:(?!<\/tr>).)*DUE(?:(?!<\/tr>).)*<\/tr>/)
    expect(html).toContain('href="https://x.app/pipeline"')
    expect(/^[\t\n\r\x20-\x7e]*$/.test(html)).toBe(true)
  })
  it('says the files are quiet when nothing is listed', () => {
    const empty = { count: 0, top: [] }
    const m = amodel({ closing: empty, disclosures: empty, missingDocs: empty, closingCount: 0, chaseCount: 0, quiet: true })
    const { text } = renderAssistantBriefing(m, { appUrl: 'https://x.app' })
    expect(text).toContain('Nothing on the files today.')
  })
})


// Table layout (HTML only; the plain-text part stays a list).
const rowWith = (html, ...bits) => (html.match(/<tr[^>]*>(?:(?!<\/tr>).)*<\/tr>/g) || []).find((r) => bits.every((b) => r.includes(b)))

describe('owner briefing tables', () => {
  const m = () => {
    const x = model()
    x.callFirst.replied.top = x.callFirst.replied.top.map((p) => ({ ...p, book: 'bay' }))
    x.slipping = { ...x.slipping, docsAging: { count: 1, top: [{ name: 'Ray Doc', detail: 'Bank statements, 12 days', book: 'bay' }] } }
    x.nothingSlipping = false
    x.today.closings = { count: 1, top: [{ name: 'Pat Lee', date: '2026-11-06' }] }
    return x
  }
  it('lays goals out as rows with target, pace and need per day', () => {
    const { html } = renderOwnerBriefing(m(), { appUrl: 'https://x.app' })
    expect(html).toContain('<table')
    const row = rowWith(html, '>Calls<')
    expect(row).toBeTruthy()
    expect(row).toContain('>40<')
    expect(row).toContain('>100<')
    expect(row).toContain('behind')
    expect(row).toContain('>4<')
  })
  it('puts the forecast and yesterday in one-row tables', () => {
    const { html } = renderOwnerBriefing(m(), { appUrl: 'https://x.app' })
    expect(rowWith(html, '$12,400', '$5,000', '$7,400')).toBeTruthy()
    expect(rowWith(html, '>Yesterday<', '>12<', '>3<')).toBeTruthy()
  })
  it('lists meetings and closings together under Today', () => {
    const { html } = renderOwnerBriefing(m(), { appUrl: 'https://x.app' })
    expect(rowWith(html, '10:00 AM', 'Deli &lt;review&gt;', '>MPG<')).toBeTruthy()
    expect(rowWith(html, 'Nov 6', 'Closing: Pat Lee', '>Bayway<')).toBeTruthy()
  })
  it('call first rows carry the reason and book, then more and cadence', () => {
    const { html } = renderOwnerBriefing(m(), { appUrl: 'https://x.app' })
    expect(rowWith(html, '>R0<', 'They reached out', 'Called back', '>Bayway<')).toBeTruthy()
    expect(rowWith(html, '+2 more')).toBeTruthy()
    expect(rowWith(html, 'Cadence due today', 'Bayway 6', 'MPG 2')).toBeTruthy()
  })
  it('slipping rows carry the issue and detail', () => {
    const { html } = renderOwnerBriefing(m(), { appUrl: 'https://x.app' })
    expect(rowWith(html, '>Ray Doc<', 'Docs aging', 'Bank statements, 12 days')).toBeTruthy()
  })
  it('stays ASCII', () => {
    expect(/^[\t\n\r\x20-\x7e]*$/.test(renderOwnerBriefing(m(), { appUrl: 'https://x.app' }).html)).toBe(true)
  })
})

describe('assistant briefing tables', () => {
  it('closing rows show date, title, agent and docs in columns', () => {
    const { html } = renderAssistantBriefing(amodel(), { appUrl: 'https://x.app' })
    expect(rowWith(html, '>Pat Lee<', 'Nov 6', 'Lone Star Title', 'Jo Ray', '>W2<')).toBeTruthy()
  })
  it('missing docs show days and a red chase row', () => {
    const { html } = renderAssistantBriefing(amodel(), { appUrl: 'https://x.app' })
    const row = rowWith(html, '>Old Olga<')
    expect(row).toContain('W2, Bank')
    expect(row).toContain('>10<')
    expect(row).toContain('Chase today')
    expect(row.startsWith('<tr style="color:#b42318">')).toBe(true)
  })
  it('a disclosure not yet due is not red', () => {
    const { html } = renderAssistantBriefing(amodel(), { appUrl: 'https://x.app' })
    expect(rowWith(html, '>Fresh Fran<').startsWith('<tr style="color:#b42318">')).toBe(false)
  })
})

describe('occasions in the owner briefing', () => {
  it('lists them under Today, and nothing without any', () => {
    const base = model()
    const occasions = { count: 6, top: [
      { name: 'Pat Example', kind: 'birthday', when: 'today', detail: 'turns 41' },
      { name: 'Lee <Sample>', kind: 'anniversary', when: 'tomorrow', detail: '1 year since closing' },
    ] }
    const { text, html } = renderOwnerBriefing({ ...base, today: { ...base.today, occasions } }, { appUrl: 'https://x.app' })
    expect(text).toContain('- Birthday: Pat Example (turns 41) today')
    expect(text).toContain('- Anniversary: Lee <Sample> (1 year since closing) tomorrow')
    expect(text).toContain('+4 more birthdays and anniversaries')
    expect(html).toContain('Anniversary: Lee &lt;Sample&gt; (1 year since closing)')
    expect(renderOwnerBriefing(base, { appUrl: 'https://x.app' }).text).not.toContain('Birthday')
  })
})

describe('points in the owner briefing', () => {
  const base = model()
  const render = (points) => renderOwnerBriefing({ ...base, numbers: { ...base.numbers, points } }, { appUrl: 'https://x.app' })
  it('says the points and the streak in both parts', () => {
    const { text, html } = render({ label: 'Yesterday', total: 64, goal: 100, streak: 3 })
    expect(text).toContain('- Yesterday: 64 of 100 Bayway points. Streak: 3 workdays at 100.')
    expect(html).toContain('Yesterday: 64 of 100 Bayway points. Streak: 3 workdays at 100.')
    expect(html).toContain('https://x.app/reports?tab=effort')
    expect(render({ label: 'Friday', total: 0, goal: 100, streak: 0 }).text).toContain('Friday: 0 of 100 Bayway points. No streak going: reach 100 today to start one.')
    expect(render({ label: 'Friday', total: 100, goal: 100, streak: 1 }).text).toContain('Streak: 1 workday at 100.')
  })
  it('leaves the line out without points', () => {
    expect(render(null).text).not.toContain('Bayway points')
    expect(render(null).html).not.toContain('Bayway points')
  })
})
