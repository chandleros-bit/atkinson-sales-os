// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let crm = { status: 'ok', results: [{ step: 'complete_task', ok: true }] }
vi.mock('../lib/writeback', () => ({ invokeCrmAction: async () => crm, useWritebackFlags: () => ({ bay: true, mpg: true }) }))
vi.mock('./Toaster', () => ({ showToast: () => {} }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ role: 'owner' }) }))
vi.mock('../lib/workItems', async (importOriginal) => ({
  ...(await importOriginal()),
  saveWorkItem: async () => ({ error: null }),
  loadChecklist: async () => ({}),
  saveChecklist: async () => ({ error: null }),
}))
vi.mock('../lib/useContactTasks', () => ({ useContactTasks: () => ({ tasks: [], loading: false }) }))
vi.mock('../lib/useBorrowerDocs', () => ({ useBorrowerDocs: () => ({ docs: [] }) }))
const { default: WorkLane } = await import('./WorkLane')

const item = { key: 'k1', kind: 'custom', book: 'bay', name: 'Marcus Ramirez', title: 'Call about docs', contactId: 'c1', status: 'open' }
const groups = [{ id: 'files', label: 'Files', items: [item] }]

let host
async function render(props) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<WorkLane sheetOnly groups={groups} onChanged={() => {}} onOpenKey={() => {}} {...props} />))
}

beforeEach(() => {
  document.body.innerHTML = ''
  crm = { status: 'ok', results: [{ step: 'complete_task', ok: true }] }
})

const press = (pred) => act(async () => [...document.querySelectorAll('button')].find(pred).click())
const choose = (label) => press((b) => b.textContent === label && b.hasAttribute('aria-pressed'))
const done = () => press((b) => b.textContent.trim() === 'Done' && !b.hasAttribute('aria-pressed'))

describe('WorkLane sheetOnly', () => {
  it('renders nothing when no file is open', async () => {
    await render({ openKey: null })
    expect(host.innerHTML).toBe('')
    expect(document.body.textContent).not.toContain('Marcus Ramirez')
  })

  it('renders nothing when openKey matches no item', async () => {
    await render({ openKey: 'nope' })
    expect(document.body.textContent).not.toContain('Marcus Ramirez')
  })

  it('renders only the file sheet, not the lane rows, when openKey matches', async () => {
    await render({ openKey: 'k1' })
    expect(document.body.textContent).toContain('Marcus Ramirez')
    expect(host.querySelector('.flex.flex-col.pb-2')).toBeNull()
  })

  it('calls onFinished after a local Done in the sheet', async () => {
    const onFinished = vi.fn()
    await render({ openKey: 'k1', onFinished })
    await choose('Done')
    await done()
    expect(onFinished).toHaveBeenCalledWith(expect.objectContaining({ key: 'k1' }))
  })

  const task = { key: 'm1', kind: 'mpg_task', taskId: 'z1', book: 'mpg', name: 'Ola Shop', title: 'Send pricing', contactId: 'c2', status: 'open' }
  it('calls onFinished after the CRM completes a Zoho task', async () => {
    const onFinished = vi.fn()
    await render({ openKey: 'm1', onFinished, groups: [{ id: 'files', items: [task] }] })
    await choose('Task done')
    await done()
    expect(onFinished).toHaveBeenCalledWith(expect.objectContaining({ key: 'm1' }))
  })

  it('does not call onFinished when the CRM refuses', async () => {
    crm = { status: 'error', results: [{ step: 'complete_task', ok: false, error: 'Zoho down' }] }
    const onFinished = vi.fn()
    await render({ openKey: 'm1', onFinished, groups: [{ id: 'files', items: [task] }] })
    await choose('Task done')
    await done()
    expect(onFinished).not.toHaveBeenCalled()
  })
})
