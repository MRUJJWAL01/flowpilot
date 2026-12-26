import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthContext } from '../context/authContext.js'
import { authValue, deferred } from './helpers.jsx'
import DashboardPage, { DashboardContent } from '../features/dashboard/pages/DashboardPage.jsx'
import AdminUsersPage from '../features/admin/pages/AdminUsersPage.jsx'
import { dashboardSummary } from '../features/dashboard/dashboard.api.js'
import { adminApi } from '../features/admin/admin.api.js'

vi.mock('../features/dashboard/dashboard.api.js', () => ({ dashboardSummary: vi.fn() }))
vi.mock('../features/admin/admin.api.js', () => ({ adminApi: { users: vi.fn(), user: vi.fn(), status: vi.fn() } }))
const summary = { websites: null, audits: { total: 0, completed: 0, failed: 0, queued: 0, running: 0 },
  averageLatestScore: null, highPriorityIssues: 0, subscription: { plan: 'FREE' },
  entitlements: { minAuditIntervalMinutes: 1440 }, usage: { current: null, limit: 1 }, recent: [], upcoming: null, latestScores: [], ai: { eligible: false } }
const account = { id: 'b'.repeat(24), name: 'Managed User', email: 'managed@example.test', role: 'USER',
  status: 'ACTIVE', plan: 'FREE', websiteCount: null, createdAt: '2026-01-01T00:00:00.000Z' }
function mount(component) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<AuthContext.Provider value={authValue({ status: 'AUTHENTICATED', user: { id: 'a'.repeat(24), role: 'ADMIN' } })}>
    <QueryClientProvider client={client}><MemoryRouter>{component}</MemoryRouter></QueryClientProvider>
  </AuthContext.Provider>)
}
beforeEach(() => { vi.clearAllMocks() })
describe('dashboard and administrative interfaces', () => {
  it('shows honest empty states and hides unavailable feature links', () => {
    mount(<DashboardContent summary={summary} />)
    expect(screen.getByText('No audits yet.')).toBeInTheDocument()
    expect(screen.getByText('No completed audits yet.')).toBeInTheDocument()
    expect(screen.getByText('Website schedules are unavailable.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add Website' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View plans' })).toHaveAttribute('href', '/billing')
  })
  it('handles dashboard loading and failed requests', async () => {
    const request = deferred()
    dashboardSummary.mockReturnValue(request.promise)
    mount(<DashboardPage />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading dashboard')
    request.reject(new Error('Dashboard unavailable.'))
    expect(await screen.findByText('Dashboard unavailable.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry connection' })).toBeInTheDocument()
  })
  it('confirms account disabling and prevents duplicate pending mutations', async () => {
    const pending = deferred()
    adminApi.users.mockResolvedValue({ data: { users: [account] }, meta: { page: 1, limit: 20, total: 1, totalPages: 1 } })
    adminApi.status.mockReturnValue(pending.promise)
    mount(<AdminUsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }))
    const dialog = screen.getByRole('dialog', { name: 'Disable account?' })
    const button = within(dialog).getByRole('button', { name: 'Disable account' })
    await userEvent.click(button)
    await userEvent.click(button)
    expect(adminApi.status).toHaveBeenCalledTimes(1)
    expect(button).toBeDisabled()
    pending.resolve({ ...account, status: 'DISABLED' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Disable account?' })).not.toBeInTheDocument())
  })
})
