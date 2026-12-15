// One way to open a person from anywhere: any name calls openPerson(id) and
// RecordHost (mounted in Layout) shows the record. A ?person=<id> link opens
// it once on load (Slack alerts, briefing emails).
const listeners = new Set()
export function openPerson(id) {
  if (id) listeners.forEach((fn) => fn(id))
}
export function onOpenPerson(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// The People tabs live under /people too; everything else there is a person.
const PEOPLE_TABS = /^\/people\/(?:borrowers|merchants|partners|activity)\/?$/
export const isRecordPath = (path) => /^\/people\/[^/]+\/?$/.test(path || '') && !PEOPLE_TABS.test(path)
