// Small pure helpers behind the record page: the next-step card, the bot
// chip, the docs reminder text and the Move stage menu.
import { isCadenceStage } from './dialList'
import { overdueDays } from './priorityQueue'
import { STAGE_TARGETS } from '../../supabase/functions/_shared/bay-stages.ts'
import { MPG_STAGE_TARGETS } from '../../supabase/functions/_shared/mpg-stages.ts'

const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'them'
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
const dayName = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

// { kind: 'task', taskId, title, dueAt, overdue, label } | { kind: 'cadence', ... } | { kind: 'none' }
export function nextStepFor({ tasks, stage, biz, now = Date.now() }) {
  const open = [...(tasks || [])].sort((a, b) => String(a.due_at || '9999').localeCompare(String(b.due_at || '9999')))[0]
  if (open) {
    const late = open.due_at ? overdueDays(open.due_at, now) : null
    const label = late == null ? 'No due date' : late > 0 ? `${plural(late, 'day')} overdue` : late === 0 ? 'Due today' : `Due ${dayName(open.due_at)}`
    return { kind: 'task', taskId: open.id, title: open.title, dueAt: open.due_at, overdue: late > 0 ? late : 0, label }
  }
  if (isCadenceStage(stage, biz)) return { kind: 'cadence', title: 'Next call attempt', label: 'On the call cadence' }
  return { kind: 'none' }
}

// drafts: this person's bot_drafts from the last 14 days.
export function botState({ drafts, lastTouchAt, name }) {
  if (!drafts?.length) return null
  const newest = drafts.map((d) => d.created_at).sort().at(-1)
  if (lastTouchAt && new Date(lastTouchAt) > new Date(newest)) return { state: 'paused', text: `Bot paused: you're talking to ${first(name)}` }
  return { state: 'active', text: 'Bot is following up' }
}

const listAnd = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

export function docsReminderText(name, docs) {
  return `Hi ${first(name)}, quick reminder on what I still need for your file: ${listAnd(docs)}. You can text photos back here or email them to me. Thanks.`
}

// Move stage menu. Lost needs a reason and stays on the board's Lost zone.
export function moveTargets(biz) {
  const list = biz === 'mpg' ? MPG_STAGE_TARGETS : STAGE_TARGETS
  return list.filter((t) => t.key !== 'lost').map((t) => ({ key: t.key, label: t.label }))
}
