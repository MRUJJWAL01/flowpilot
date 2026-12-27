import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { deferred } from './helpers.jsx'
import { auditApi } from '../features/audit/audit.api.js'
import AuditRunControls from '../features/audit/components/AuditRunControls.jsx'

vi.mock('../features/audit/audit.api.js', () => ({ auditApi: { run: vi.fn() } }))
beforeEach(() => { vi.clearAllMocks() })
function mount(props = {}) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}><AuditRunControls websiteId={'a'.repeat(24)}
    website={{ status: 'ACTIVE' }} minAuditIntervalMinutes={1440} latest={null} {...props} /></QueryClientProvider>)
}
describe('manual audit controls', () => {
  it('blocks paused, active and frequency-limited requests', () => {
    const view = mount({ website: { status: 'PAUSED' } })
    expect(screen.getByRole('button', { name: 'Run Audit' })).toBeDisabled()
    view.unmount()
    const running = mount({ latest: { status: 'RUNNING' } })
    expect(screen.getByRole('button', { name: 'Run Audit' })).toBeDisabled()
    running.unmount()
    mount({ latest: { status: 'COMPLETED', createdAt: new Date().toISOString() } })
    expect(screen.getByRole('button', { name: 'Run Audit' })).toBeDisabled()
    expect(screen.getByText(/Next available:/)).toBeInTheDocument()
  })
  it('shows one timestamp when the schedule and next eligibility display the same time', () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-28T10:00:00Z').getTime())
    mount({ website: { status: 'ACTIVE', nextAuditAt: '2026-12-28T12:00:10Z' },
      latest: { status: 'COMPLETED', createdAt: '2026-12-27T12:00:05Z' } })
    expect(screen.getByText('Next scheduled:')).toBeInTheDocument()
    expect(screen.queryByText('Next available:')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run Audit' })).toBeDisabled()
  })
  it('prevents duplicate pending submissions and keeps the request key when a request fails', async () => {
    const first = deferred()
    auditApi.run.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ auditId: 'run', status: 'QUEUED' })
    mount()
    const button = screen.getByRole('button', { name: 'Run Audit' })
    await userEvent.click(button)
    await userEvent.click(button)
    expect(auditApi.run).toHaveBeenCalledTimes(1)
    expect(button).toBeDisabled()
    first.reject(new Error('Connection lost. Try again.'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Connection lost. Try again.')
    await userEvent.click(button)
    await waitFor(() => expect(auditApi.run).toHaveBeenCalledTimes(2))
    expect(auditApi.run.mock.calls[0]).toEqual(auditApi.run.mock.calls[1])
    expect(button).toBeDisabled()
  })
})
