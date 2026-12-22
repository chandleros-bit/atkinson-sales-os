// Arive CSV import: pick the export, read the preview, confirm. Parsing and
// the preview are pure (lib/csv.js, lib/ariveImport.js); saving is
// lib/loansData.js.
import { useEffect, useState } from 'react'
import { parseCsv } from '../lib/csv'
import { buildPreview } from '../lib/ariveImport'
import { fetchBayContacts, saveImport } from '../lib/loansData'
import { fundedTagNote } from '../lib/fundedTagData'
import Button from './ui/Button'
import Modal from './ui/Modal'
import { showToast } from './Toaster'

const LINES = [
  ['new', 'new loans'],
  ['updated', 'updated'],
  ['unchanged', 'unchanged'],
  ['scenario', 'scenario files (hidden by default)'],
  ['unmatched', 'not matched to a contact'],
  ['missing', 'in the OS but not in this file (kept)'],
  ['skipped', 'rows skipped (no loan ID or repeated)'],
]

export default function LoanImport({ existing, rates, onClose, onImported }) {
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  // Set when the loans saved but the sync_log insert failed.
  const [warning, setWarning] = useState(null)

  // After a warning the loans are in, so closing still reloads the page.
  const dismiss = warning ? onImported : onClose
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !busy && dismiss()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, dismiss])

  async function pick(e) {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    setError(null)
    setPreview(null)
    // Without it every loan would import as assisted (the lower split).
    if (!String(rates.lo_name || '').trim()) {
      input.value = ''
      setError('Add your name as loan officer first (the Rates button at the top), then import.')
      return
    }
    setBusy(true)
    try {
      const text = await file.text()
      // Cleared so picking the same file again fires change again.
      input.value = ''
      const { header, rows } = parseCsv(text)
      const contacts = await fetchBayContacts()
      if (contacts.error) throw contacts.error
      const p = buildPreview({ header, rows, existing, contacts: contacts.data || [], loName: rates.lo_name })
      if (p.error) setError(p.error)
      else setPreview(p)
    } catch (err) {
      setError(String(err?.message || err))
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    setError(null)
    setBusy(true)
    const { error: err, warning: warn, statusDrafts, statusTexts, fundedTags } = await saveImport(preview)
    setBusy(false)
    if (err) { setError(err.message); return }
    if (statusDrafts > 0) showToast({ tone: 'ok', text: `${statusDrafts} status update ${statusDrafts === 1 ? 'draft is' : 'drafts are'} waiting in Drafts` })
    if (statusTexts > 0) showToast({ tone: 'ok', text: `${statusTexts} ${statusTexts === 1 ? 'text is' : 'texts are'} waiting in Today` })
    const tagNote = fundedTags && fundedTagNote(fundedTags)
    if (tagNote) showToast({ tone: fundedTags.unmatched || fundedTags.stopped ? 'partial' : 'ok', text: tagNote })
    // The loans are in, so the page still reloads, but only once the warning
    // has been read: the parent closes this dialog in onImported.
    if (warn) { setWarning(warn); return }
    onImported()
  }

  return (
    <Modal variant="dialog" label="Import Arive loans" onClose={dismiss} dismissible={!busy}>
        <div className="text-ui font-semibold">Import Arive loans</div>
        <p className="mt-1 text-body text-muted">Export the saved “Pipeline” report (Reports › Pipeline Reports) from Arive as CSV and pick it here.</p>
        <input type="file" accept=".csv,text/csv" aria-label="Arive CSV export" autoFocus onChange={pick} disabled={busy || !!warning} className="mt-3 block w-full text-body" />
        {busy && <div className="mt-3 text-body text-muted">Working…</div>}
        {error && <div className="mt-3 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-caption text-neg-ink">{error}</div>}
        {warning && (
          <div role="status" className="mt-3 rounded-lg border px-3 py-2 text-caption" style={{ borderColor: 'var(--warn-line)', background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>
            {warning}
          </div>
        )}
        {preview && (
          <div className="mt-4 text-body">
            <div className="font-semibold">{preview.counts.total} loans in this file</div>
            <ul className="mt-2 space-y-0.5">
              {LINES.filter(([k]) => preview.counts[k] > 0).map(([k, label]) => (
                <li key={k}><span className="num font-semibold">{preview.counts[k]}</span> {label}</li>
              ))}
            </ul>
            {preview.unknownStages.length > 0 && (
              <div className="mt-2 text-caption text-[color:var(--bay-gold)]">Unknown stages (imported as Other): {preview.unknownStages.join(', ')}</div>
            )}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          {warning ? (
            <Button size="sm" onClick={() => onImported()}>Done</Button>
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
              <Button size="sm" onClick={confirm} disabled={!preview || busy}>
                Import {preview ? preview.counts.total : ''} loans
              </Button>
            </>
          )}
        </div>
    </Modal>
  )
}
