import { vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthContext } from '../context/authContext.js'
import { AUTH_STATUS } from '../constants/auth.js'

export const testUser = { id: 'a'.repeat(24), name: 'Test User', email: 'user@example.test',
  role: 'USER', status: 'ACTIVE', createdAt: '2026-01-01T00:00:00.000Z' }
export const testPassword = 'test-only-password-123'
export function authValue(overrides = {}) {
  const status = overrides.status || AUTH_STATUS.UNAUTHENTICATED
  return {
    status, user: status === AUTH_STATUS.AUTHENTICATED ? testUser : null,
    isAuthenticated: status === AUTH_STATUS.AUTHENTICATED,
    isInitializing: status === AUTH_STATUS.INITIALIZING, authError: null, notice: null, logoutError: null,
    login: vi.fn().mockResolvedValue(testUser), register: vi.fn().mockResolvedValue(testUser),
    resetPassword: vi.fn().mockResolvedValue(), changePassword: vi.fn().mockResolvedValue(),
    updateProfile: vi.fn().mockResolvedValue({ ...testUser, name: 'Updated Name' }),
    logout: vi.fn().mockResolvedValue(), logoutAll: vi.fn().mockResolvedValue(),
    retryLogout: vi.fn().mockResolvedValue(), retrySessionRestoration: vi.fn(),
    ...overrides,
  }
}
export function renderAuth(element, { auth = authValue(), entry = '/login' } = {}) {
  return {
    auth,
    ...render(<AuthContext.Provider value={auth}><MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path={typeof entry === 'string' ? entry.split(/[?#]/)[0] : entry.pathname} element={element} />
        <Route path="/dashboard" element={<p>Dashboard destination</p>} />
        <Route path="/settings" element={<p>Settings destination</p>} />
        <Route path="/login" element={<p>Sign-in destination</p>} />
        <Route path="/forgot-password" element={<p>Recovery destination</p>} />
      </Routes>
    </MemoryRouter></AuthContext.Provider>),
  }
}
export function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
