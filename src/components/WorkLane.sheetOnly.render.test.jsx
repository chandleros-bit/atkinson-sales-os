// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../lib/writeback', () => ({ invokeCrmAction: async () => ({ status: 'ok', results: [] }), useWritebackFlags: () => ({}) }))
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
})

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
})
