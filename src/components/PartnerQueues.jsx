// The two Partners queues (Updog specs Release 1 #6, 04-screens/06-partners.md).
// New from loans: agents the Arive sync added, to Keep or Ignore.
// Who sent these?: loans with no referral source; pick a partner, mark it not
// a referral, or type a source. Both save to Supabase and tell the page.
import { useState } from 'react'
import PersonLink from './PersonLink'
import { showToast } from './Toaster'
import { friendlyError } from '../lib/friendlyError'
import { fmtMoney } from '../lib/overviewDash'
import { reviewPartner, saveReferral } from '../lib/partners'
import { referralRow, searchPartners } from '../lib/partnerQueues'

const BTN = 'min-h-[32px] rounded-full border border-line2 px-3 text-body font-medium hover:bg-hoverbg disabled:opacity-50'
const SEL = 'rounded-lg border border-line2 bg-transparent px-2 py-1 text-body'
const day = (iso) => {
  if (!iso) return ''
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

export function NewFromLoans({ rows, onReviewed }) {
  const [busy, setBusy] = useState(null)
  const review = async (p, hide) => {
    setBusy(p.id)
    try {
      onReviewed(p.id, await reviewPartner(p.id, { hide }))
    } catch (e) {
      showToast({ tone: 'error', text: friendlyError(e) })
    } finally {
      setBusy(null)
    }
  }
  if (!rows.length) return <p className="text-body text-muted">Every agent on your loans is already a partner.</p>
  return (
    <div className="flex flex-col gap-2">
      <p className="text-body text-muted">Agents from your Arive loans, added as prospects. Keep the ones worth working; Ignore takes them off your lists.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-body">
          <thead>
            <tr className="text-left text-caption text-dim">
              <th className="py-1 pr-3">Agent</th><th className="pr-3">Brokerage</th><th className="pr-3">Email</th>
              <th className="pr-3 text-right">Loans together</th><th className="pr-3">Last loan</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} data-new-agent={p.id} className="border-t border-line">
                <td className="py-1.5 pr-3"><PersonLink id={p.contact_id}>{p.name}</PersonLink></td>
                <td className="pr-3 text-muted">{p.brokerage || ''}</td>
                <td className="pr-3 text-muted">{p.email || ''}</td>
                <td className="num pr-3 text-right">{p.loanCount ? `${p.loanCount} · ${fmtMoney(p.loanVolume)}` : '0'}</td>
                <td className="pr-3 text-muted">{day(p.lastLoanOn)}</td>
                <td className="whitespace-nowrap text-right">
                  <button type="button" data-keep disabled={busy === p.id} onClick={() => review(p, false)} className={BTN}>Keep</button>{' '}
                  <button type="button" data-ignore disabled={busy === p.id} onClick={() => review(p, true)} className={BTN}>Ignore</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function PickSource({ loan, partners, onSaved }) {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const hits = searchPartners(partners, q, 5)
  const save = async (choice) => {
    const row = referralRow(loan.id, choice)
    if (!row) return
    setBusy(true)
    try {
      await saveReferral(row)
      onSaved(loan.id, row)
    } catch (e) {
      showToast({ tone: 'error', text: friendlyError(e) })
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label={`Who sent ${loan.borrower_name || 'this loan'}`} placeholder="Search partners or type a source"
          value={q} disabled={busy} onChange={(e) => setQ(e.target.value)} className={`${SEL} min-w-[220px]`} />
        <button type="button" data-not-referral disabled={busy} onClick={() => save({ notReferral: true })} className={BTN}>Not a referral</button>
        {q.trim() && !hits.length && (
          <button type="button" data-save-source disabled={busy} onClick={() => save({ source: q })} className={BTN}>Save “{q.trim()}” as the source</button>
        )}
      </div>
      {hits.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {hits.map((p) => (
            <li key={p.id}>
              <button type="button" data-pick={p.id} disabled={busy} onClick={() => save({ partner: p })} className={BTN}>
                {p.name}{p.brokerage ? <span className="text-muted"> · {p.brokerage}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function WhoSentThese({ loans, partners, onSaved }) {
  if (!loans.length) return <p className="text-body text-muted">Every loan has a source.</p>
  return (
    <div className="flex flex-col gap-2">
      <p className="text-body text-muted">FollowUpBoss doesn't track who referred a loan, so it's saved here. Pick the partner, or mark it not a referral.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-body">
          <thead>
            <tr className="text-left text-caption text-dim">
              <th className="py-1 pr-3">Borrower</th><th className="pr-3">Status</th><th className="pr-3">Applied</th><th>Who sent them?</th>
            </tr>
          </thead>
          <tbody>
            {loans.map((l) => (
              <tr key={l.id} data-who-loan={l.id} className="border-t border-line align-top">
                <td className="py-1.5 pr-3"><PersonLink id={l.contact_id}>{l.borrower_name || 'Unnamed borrower'}</PersonLink></td>
                <td className="pr-3 text-muted">{l.stage || ''}</td>
                <td className="pr-3 text-muted">{day(l.application_on)}</td>
                <td className="py-1.5"><PickSource loan={l} partners={partners} onSaved={onSaved} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
