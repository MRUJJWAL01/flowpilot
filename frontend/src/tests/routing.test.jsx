import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthContext } from '../context/authContext.js'
import ProtectedRoute from '../routes/ProtectedRoute.jsx'
import PublicOnlyRoute from '../routes/PublicOnlyRoute.jsx'
import RoleRoute from '../routes/RoleRoute.jsx'
import RootRoute from '../routes/RootRoute.jsx'
import { authValue } from './helpers.jsx'

function Destination() {
  const location = useLocation()
  return <p>{location.pathname}:{location.state?.from}</p>
}
function renderGuard(guard, auth, path = '/settings') {
  return render(<AuthContext.Provider value={auth}><MemoryRouter initialEntries={[path]}><Routes>
    <Route element={guard}><Route path={path} element={<p>Protected content</p>} /></Route>
    <Route path="/login" element={<Destination />} /><Route path="/dashboard" element={<Destination />} />
    <Route path="/403" element={<Destination />} />
  </Routes></MemoryRouter></AuthContext.Provider>)
}
describe('authentication route policy', () => {
  it('redirects signed-out users and remembers their safe destination', () => {
    renderGuard(<ProtectedRoute />, authValue())
    expect(screen.getByText('/login:/settings')).toBeInTheDocument()
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
  })
  it('allows authenticated users to reach protected content', () => {
    renderGuard(<ProtectedRoute />, authValue({ status: 'AUTHENTICATED' }))
    expect(screen.getByText('Protected content')).toBeInTheDocument()
  })
  it('waits during restoration without rendering login or private content', () => {
    renderGuard(<ProtectedRoute />, authValue({ status: 'INITIALIZING' }))
    expect(screen.getByRole('status')).toHaveTextContent('Loading your account')
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
    expect(screen.queryByText('/login:/settings')).not.toBeInTheDocument()
  })
  it('offers an explicit retry after a temporary restoration error', async () => {
    const auth = authValue({ status: 'ERROR', authError: new Error('Unable to connect. Please try again.') })
    renderGuard(<ProtectedRoute />, auth)
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(auth.retrySessionRestoration).toHaveBeenCalledOnce()
  })
  it('redirects authenticated users away from public-only pages', () => {
    renderGuard(<PublicOnlyRoute />, authValue({ status: 'AUTHENTICATED' }), '/login')
    expect(screen.getByText('/dashboard:')).toBeInTheDocument()
  })
  it('rejects an unauthorized role without rendering its content', () => {
    renderGuard(<RoleRoute allowedRoles={['ADMIN']} />, authValue({ status: 'AUTHENTICATED' }))
    expect(screen.getByText('/403:')).toBeInTheDocument()
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
  })
  it('accepts the current administrative role', () => {
    renderGuard(<RoleRoute allowedRoles={['ADMIN']} />, authValue({ status: 'AUTHENTICATED', user: { role: 'ADMIN' } }))
    expect(screen.getByText('Protected content')).toBeInTheDocument()
  })
  it.each([['UNAUTHENTICATED', '/login:'], ['AUTHENTICATED', '/dashboard:']])('routes the root for %s', (status, destination) => {
    render(<AuthContext.Provider value={authValue({ status })}><MemoryRouter><Routes>
      <Route path="/" element={<RootRoute />} /><Route path="/login" element={<Destination />} />
      <Route path="/dashboard" element={<Destination />} />
    </Routes></MemoryRouter></AuthContext.Provider>)
    expect(screen.getByText(destination)).toBeInTheDocument()
  })
})
