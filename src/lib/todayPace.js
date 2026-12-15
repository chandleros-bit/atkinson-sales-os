// Today's numbers pace (assumes an 8 AM to 6 PM day) and the phone swipe threshold. Pure.
const START = 8
const END = 18

const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0)

export function pace(done, target, now = Date.now()) {
  const d = Math.round(count(done))
  const t = Math.round(count(target))
  if (!t) return { done: d, target: 0, pct: 0, status: 'On pace' }
  const date = new Date(now)
  const h = date.getHours() + date.getMinutes() / 60
  const frac = Math.min(1, Math.max(0, (h - START) / (END - START)))
  const expected = Math.round(t * frac)
  return { done: d, target: t, pct: Math.min(100, Math.round((d / t) * 100)), status: d >= expected ? 'On pace' : 'Behind' }
}

export const SWIPE_PX = 80
export const swipeAction = (dx) => (dx >= SWIPE_PX ? 'done' : dx <= -SWIPE_PX ? 'tomorrow' : null)
