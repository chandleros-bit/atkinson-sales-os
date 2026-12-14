// On a page that belongs to one book (People > Borrowers, Reports > Loans...)
// the business switch would do nothing, so the top bar shows whose page it is
// instead: a pill with a lock, in the book's ink (spec 2026-12-10 navigation).
import Icon from './Icon'

const BOOKS = {
  bay: { label: 'Bayway', ink: 'var(--bay-ink)' },
  mpg: { label: 'MPG', ink: 'var(--mpg-ink)' },
}

export default function LockedBook({ book }) {
  const b = BOOKS[book]
  if (!b) return null
  return (
    <span
      data-locked-book={book}
      title={`This page is ${b.label} only.`}
      className="inline-flex min-h-[34px] flex-none items-center gap-1.5 rounded-full border border-line2 bg-panel px-3 text-ui font-semibold"
      style={{ color: b.ink }}
    >
      <Icon name="lock" size={14} strokeWidth={2} />
      <span className="sr-only">This page is </span>
      {b.label}
      <span className="sr-only"> only</span>
    </span>
  )
}
