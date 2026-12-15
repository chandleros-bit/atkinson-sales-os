import { describe, it, expect } from 'vitest'
import { parseVoiceTask, parseRecordCommand, parseTime } from './voiceTask'

// Local time, as the other day-math tests. 2026-10-22 is a Thursday.
const NOW = new Date('2026-10-22T10:00:00').getTime()
const parse = (text) => parseVoiceTask(text, NOW)

describe('parseVoiceTask', () => {
  it('reads the book, the task, the due day and who it is about', () => {
    expect(parse('MPG send Vinay picture of shipping receipt for reimbursement, today')).toEqual({
      book: 'mpg',
      title: 'Send Vinay picture of shipping receipt for reimbursement',
      dueOn: '2026-10-22',
      names: ['Vinay'],
    })
  })

  it('hears the book however speech writes it', () => {
    expect(parse('m p g call the bank').book).toBe('mpg')
    expect(parse('M.P.G. call the bank').book).toBe('mpg')
    expect(parse('Bayway order appraisal for Ana Ruiz').book).toBe('bay')
    expect(parse('bay way order appraisal').book).toBe('bay')
    expect(parse('order appraisal').book).toBe(null)
    expect(parse('Bayway, order appraisal').title).toBe('Order appraisal')
  })

  it('reads relative days', () => {
    expect(parse('call lender tomorrow').dueOn).toBe('2026-10-23')
    expect(parse('call lender tonight').dueOn).toBe('2026-10-22')
    expect(parse('call lender by Monday').dueOn).toBe('2026-10-26')
    expect(parse('call lender on Thursday').dueOn).toBe('2026-10-29') // today is Thursday: next one
    expect(parse('call lender next Tuesday').dueOn).toBe('2026-10-27') // already next week
    expect(parse('call lender next Friday').dueOn).toBe('2026-10-30') // not tomorrow
    expect(parse('call lender next week').dueOn).toBe('2026-10-26')
    expect(parse('call lender end of week').dueOn).toBe('2026-10-23')
    expect(parse('call lender in 3 days').dueOn).toBe('2026-10-25')
    expect(parse('call lender in two weeks').dueOn).toBe('2026-11-05')
  })

  it('reads calendar dates, rolling past ones into next year', () => {
    expect(parse('send docs October 30th').dueOn).toBe('2026-10-30')
    expect(parse('send docs due Nov 2').dueOn).toBe('2026-11-02')
    expect(parse('send docs by 11/5').dueOn).toBe('2026-11-05')
    expect(parse('send docs Jan 3').dueOn).toBe('2027-01-03')
  })

  it('takes the date out of the title, with its "due" / "by" / "on"', () => {
    expect(parse('Bayway send docs due tomorrow').title).toBe('Send docs')
    expect(parse('MPG call Rita by Friday.').title).toBe('Call Rita')
    expect(parse('MPG today call Rita').title).toBe('Call Rita')
  })

  it('leaves the due day empty when none is said', () => {
    expect(parse('MPG send Vinay the receipt')).toMatchObject({ dueOn: null, title: 'Send Vinay the receipt' })
  })

  it('suggests the names to look up as leads', () => {
    expect(parse('MPG call ana ruiz about her statements').names).toEqual(['ana'])
    expect(parse('Bayway email John Smith the estimate').names).toEqual(['John', 'Smith'])
    expect(parse('Bayway order appraisal').names).toEqual([])
  })

  it('gives nothing for silence', () => {
    expect(parse('   ')).toEqual({ book: null, title: '', dueOn: null, names: [] })
  })
})

describe('parseTime', () => {
  it('reads clock times', () => {
    expect(parseTime('Friday 10am')).toBe('10:00')
    expect(parseTime('at 3:30 pm')).toBe('15:30')
    expect(parseTime('12 pm')).toBe('12:00')
    expect(parseTime('12am')).toBe('00:00')
    expect(parseTime('at 14:15')).toBe('14:15')
    expect(parseTime('Friday')).toBeNull()
  })
  it('handles empty input and out-of-range clocks', () => {
    expect(parseTime('')).toBeNull()
    expect(parseTime(null)).toBeNull()
    expect(parseTime('at 25:00')).toBeNull()
    expect(parseTime('at 13pm')).toBeNull()
  })
})

describe('parseRecordCommand', () => {
  const nextTask = { id: 't1', title: 'Call about rate lock' }
  const targets = [
    { key: 'pre_approved', label: 'Pre-Approved' },
    { key: 'disclosed', label: 'Disclosed' },
  ]
  const cmd = (text, o = {}) => parseRecordCommand(text, { now: NOW, nextTask, targets, ...o })

  it('saves plain text as a note', () => {
    expect(cmd('Talked to Marcus, he wants to wait until after the holidays')).toEqual({
      kind: 'note', body: 'Talked to Marcus, he wants to wait until after the holidays',
    })
  })
  it('reschedules the next step, with a time', () => {
    expect(cmd('push the lock call to Friday 10am')).toEqual({
      kind: 'reschedule', taskId: 't1', title: 'Call about rate lock', dueOn: '2026-10-23', time: '10:00',
      preview: 'Move "Call about rate lock" to Fri, Oct 23, 10:00 AM. Confirm?',
    })
  })
  it('reschedules to a day without a time', () => {
    expect(cmd('move it to next Monday')).toMatchObject({ kind: 'reschedule', dueOn: '2026-10-26', time: null })
  })
  it('adds a task with a date, or tomorrow', () => {
    expect(cmd('add task: order appraisal Monday')).toMatchObject({ kind: 'task', title: 'Order appraisal', dueOn: '2026-10-26', time: null })
    expect(cmd('task send the LE')).toMatchObject({ kind: 'task', title: 'Send the LE', dueOn: '2026-10-23' })
  })
  it('sets temperature', () => {
    expect(cmd('hot')).toEqual({ kind: 'temperature', temperature: 'hot', preview: 'Set temperature to Hot. Confirm?' })
    expect(cmd('mark him warm').temperature).toBe('warm')
    expect(cmd('set temperature to cold').temperature).toBe('cold')
  })
  it('moves stage when the name matches', () => {
    expect(cmd('move to pre-approved')).toEqual({ kind: 'stage', target: 'pre_approved', label: 'Pre-Approved', preview: 'Move to Pre-Approved. Confirm?' })
    expect(cmd('move him to Disclosed').target).toBe('disclosed')
  })
  it('a verb plus a day reads as a task, flagged so a note is one tap away', () => {
    expect(cmd('call him Friday about the appraisal')).toMatchObject({
      kind: 'task', title: 'Call him about the appraisal', dueOn: '2026-10-23', ambiguous: true,
    })
  })
  it('without a next step, a reschedule becomes a new task', () => {
    expect(cmd('push the lock call to Friday', { nextTask: null })).toMatchObject({ kind: 'task', title: 'The lock call', dueOn: '2026-10-23' })
  })
  it('only notes and tasks for the assistant', () => {
    expect(cmd('hot', { limited: true }).kind).toBe('note')
    expect(cmd('add task: order appraisal Monday', { limited: true }).kind).toBe('task')
  })

  // Edge cases
  it('empty or blank input is an empty note, never a command', () => {
    expect(cmd('')).toEqual({ kind: 'note', body: '' })
    expect(cmd('   ')).toEqual({ kind: 'note', body: '' })
    expect(cmd(null)).toEqual({ kind: 'note', body: '' })
    expect(cmd(undefined).kind).toBe('note')
  })
  it('a stage name that matches nothing is a note, and Lost is never a target', () => {
    expect(cmd('move to nowhere').kind).toBe('note')
    expect(cmd('move to lost').kind).toBe('note')
    expect(cmd('move to pre', {}).kind).toBe('note')
    expect(cmd('move to Disclosed', { targets: [] }).kind).toBe('note')
  })
  it('an ambiguous stage name (two targets match) is a note', () => {
    const dup = [{ key: 'a', label: 'Docs Out' }, { key: 'b', label: 'Docs-Out' }]
    expect(cmd('move to docs out', { targets: dup }).kind).toBe('note')
  })
  it('the assistant cannot move stage or reschedule', () => {
    expect(cmd('move to pre-approved', { limited: true }).kind).toBe('note')
    expect(cmd('push the call to Friday', { limited: true }).kind).toBe('note')
  })
  it('a time without a day means today', () => {
    expect(cmd('push the lock call to 3pm')).toMatchObject({ kind: 'reschedule', dueOn: '2026-10-22', time: '15:00' })
  })
  it('a task with a time but no day lands tomorrow with that time', () => {
    expect(cmd('add task: call Marcus at 9:30am')).toMatchObject({ kind: 'task', title: 'Call Marcus', dueOn: '2026-10-23', time: '09:30' })
  })
  it('previews 12am and 12pm correctly', () => {
    expect(cmd('push the lock call to Friday 12pm').preview).toContain('12:00 PM')
    expect(cmd('push the lock call to Friday 12am').preview).toContain('12:00 AM')
    expect(cmd('push the lock call to Friday 12am').time).toBe('00:00')
  })
  it('a bare task keyword with nothing after it is a note', () => {
    expect(cmd('task').kind).toBe('note')
    expect(cmd('add task:').kind).toBe('note')
  })
  it('a task with no day defaults to the next weekday', () => {
    const fri = new Date('2026-10-23T10:00:00').getTime()
    expect(cmd('task send the LE', { now: fri }).dueOn).toBe('2026-10-26')
  })

  it('an explicit "tomorrow" on a Friday is Saturday', () => {
    const fri = new Date('2026-10-23T10:00:00').getTime()
    expect(cmd('task send the LE tomorrow', { now: fri }).dueOn).toBe('2026-10-24')
  })
  it('ignores a Lost target even if a caller passes one', () => {
    const t = [{ key: 'lost', label: 'Lost' }, ...targets]
    expect(cmd('move to lost', { targets: t }).kind).toBe('note')
    expect(cmd('move to disclosed', { targets: t }).target).toBe('disclosed')
  })
  it('a time-only reschedule that already passed today rolls to tomorrow', () => {
    expect(cmd('push it to 9am')).toMatchObject({ kind: 'reschedule', dueOn: '2026-10-23', time: '09:00' })
    expect(cmd('push it to 9am').preview).toContain('Fri, Oct 23, 9:00 AM')
    expect(cmd('push it to 3pm')).toMatchObject({ dueOn: '2026-10-22', time: '15:00' })
    expect(cmd('push it to 10am')).toMatchObject({ dueOn: '2026-10-23' }) // 10:00 is not in the future
  })
  it('a stated day is never moved, even if its time has passed', () => {
    expect(cmd('push it to today 9am')).toMatchObject({ dueOn: '2026-10-22', time: '09:00' })
  })
  it('a task with a time and no day is never in the past', () => {
    expect(cmd('task call Bob at 9:30am')).toMatchObject({ dueOn: '2026-10-23', time: '09:30' })
  })
  it('a no-day, no-next-step reschedule becomes a task that rolls forward too', () => {
    expect(cmd('push the call to 9am', { nextTask: null })).toMatchObject({ kind: 'task', dueOn: '2026-10-23', time: '09:00' })
  })
  it('a clock time with no am/pm: 1 to 6 is PM, 7 to 11 AM, 24-hour unchanged', () => {
    expect(parseTime('at 3:30')).toBe('15:30')
    expect(parseTime('at 1:00')).toBe('13:00')
    expect(parseTime('at 6:59')).toBe('18:59')
    expect(parseTime('at 7:00')).toBe('07:00')
    expect(parseTime('at 11:15')).toBe('11:15')
    expect(parseTime('at 12:30')).toBe('12:30')
    expect(parseTime('at 14:15')).toBe('14:15')
    expect(parseTime('at 3:30 am')).toBe('03:30')
    expect(cmd('push it to Friday at 3:30')).toMatchObject({ dueOn: '2026-10-23', time: '15:30' })
  })
})
