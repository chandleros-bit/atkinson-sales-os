// Grey stand-ins drawn in the shape of what's loading, so the page doesn't jump
// when the data arrives. Each page builds its own from these parts:
//
//   <Loading label="Loading tasks">
//     <SkeletonRows rows={6} />
//   </Loading>
//
// Loading is the one live region: a screen reader hears the label once,
// while the grey shapes themselves stay hidden from it. The shimmer is
// .os-bone in index.css; reduced motion leaves it still.

// Row widths vary a little so a list doesn't read as a solid block.
const WIDTHS = ['72%', '58%', '84%', '64%', '76%', '52%', '68%', '80%']

export function Bone({ className = '', style }) {
  return <div className={`os-bone rounded-md ${className}`} style={style} />
}

export function Loading({ label = 'Loading', className = '', children }) {
  return (
    <div role="status" aria-busy="true" data-loading className={className}>
      <span className="sr-only">{label}…</span>
      <div aria-hidden="true">{children}</div>
    </div>
  )
}

// A card of list rows: tag, title (with a second line on phones), trailing
// action. 49px rows, the height of a task or lead row.
export function SkeletonRows({ rows = 5, className = '' }) {
  return (
    <div data-skeleton="rows" className={`overflow-hidden rounded-card border border-line bg-panel ${className}`}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex min-h-[49px] items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
          <Bone className="hidden h-5 w-12 flex-none sm:block" />
          <div className="min-w-0 flex-1">
            <Bone className="h-3.5" style={{ width: WIDTHS[i % WIDTHS.length] }} />
            <Bone className="mt-2 h-3 w-1/3 sm:hidden" />
          </div>
          <Bone className="hidden h-3.5 w-28 flex-none lg:block" />
          <Bone className="h-7 w-16 flex-none rounded-lg" />
        </div>
      ))}
    </div>
  )
}

// Number tiles (Pipeline's KPI cards): icon, label, big figure.
export function SkeletonTiles({ count = 4, className = '' }) {
  return (
    <div data-skeleton="tiles" className={`grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4 ${className}`}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="cc-card p-4 sm:p-5">
          <Bone className="h-10 w-10 rounded-lg" />
          <Bone className="mt-4 h-3.5 w-2/3 sm:mt-5" />
          <Bone className="mt-2 h-7 w-1/2" />
        </div>
      ))}
    </div>
  )
}

// A card with a title and a few lines or rows: Overview and Workbench panels.
export function SkeletonCard({ lines = 3, tall = false, className = '' }) {
  return (
    <div data-skeleton="card" className={`cc-card p-5 ${className}`}>
      <Bone className="h-4 w-40" />
      <Bone className="mt-2 h-3 w-24" />
      <div className={`mt-5 flex flex-col ${tall ? 'gap-4' : 'gap-3'}`}>
        {Array.from({ length: lines }, (_, i) => (
          <Bone key={i} className={tall ? 'h-9' : 'h-3.5'} style={tall ? undefined : { width: WIDTHS[(i + 2) % WIDTHS.length] }} />
        ))}
      </div>
    </div>
  )
}

// A few text lines with no card chrome, for a spot inside a card or sheet
// (a contact's tasks, the person sheet, a funnel card).
export function SkeletonLines({ lines = 3, className = '' }) {
  return (
    <div data-skeleton="lines" className={`flex flex-col gap-2.5 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <Bone key={i} className="h-3.5" style={{ width: WIDTHS[(i + 1) % WIDTHS.length] }} />
      ))}
    </div>
  )
}

// A table with a header row (Loans): fixed column count, 37px rows.
export function SkeletonTable({ rows = 8, cols = 6, className = '' }) {
  return (
    <div data-skeleton="table" className={`overflow-hidden rounded-card border border-line bg-panel ${className}`}>
      <div className="flex gap-4 bg-panel2 px-3 py-2.5">
        {Array.from({ length: cols }, (_, c) => (
          <Bone key={c} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex min-h-[37px] items-center gap-4 border-t border-line px-3 py-2">
          {Array.from({ length: cols }, (_, c) => (
            <Bone key={c} className="h-3.5 flex-1" style={{ maxWidth: c === 0 ? WIDTHS[r % WIDTHS.length] : undefined }} />
          ))}
        </div>
      ))}
    </div>
  )
}

// While a page's code is still downloading (Layout's Suspense): header and rows.
export function PageSkeleton({ label = 'Loading page' }) {
  return (
    <Loading label={label}>
      <Bone className="h-3 w-24" />
      <Bone className="mt-3 h-7 w-56" />
      <Bone className="mt-3 h-3.5 w-full max-w-md" />
      <SkeletonRows rows={6} className="mt-6" />
    </Loading>
  )
}
