import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import AuthProvider from '../context/AuthContext.jsx'
import { useAuth } from '../hooks/useAuth.js'
import { authApi } from '../features/auth/auth.api.js'
import { testUser, deferred } from './helpers.jsx'

vi.mock('../features/auth/auth.api.js', () => ({ authApi: { refresh: vi.fn(), me: vi.fn() } }))
function Status() {
  const auth = useAuth()
  return <p>{auth.isAuthenticated ? auth.user.name : auth.status}</p>
}
describe('application initialization', () => {
  it('performs one restoration through StrictMode remounts and publishes the verified user', async () => {
    const pending = deferred()
    authApi.refresh.mockReturnValue(pending.promise)
    authApi.me.mockResolvedValue(testUser)
    const view = render(<StrictMode><AuthProvider><Status /></AuthProvider></StrictMode>)
    expect(screen.getByText('INITIALIZING')).toBeVisible()
    await waitFor(() => expect(authApi.refresh).toHaveBeenCalledOnce())
    pending.resolve({ accessToken: 'test-only-restored', expiresIn: 900 })
    expect(await screen.findByText('Test User')).toBeVisible()
    expect(authApi.me).toHaveBeenCalledOnce()
    view.rerender(<StrictMode><AuthProvider><Status /></AuthProvider></StrictMode>)
    expect(authApi.refresh).toHaveBeenCalledOnce()
  })
})
