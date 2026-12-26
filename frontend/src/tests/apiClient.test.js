import { AxiosError, CanceledError } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import { apiClient } from '../api/apiClient.js'
import { ApiClientError } from '../api/apiErrors.js'
import { authClient } from '../api/authClient.js'
import { authSession } from '../services/authSession.service.js'
import { authApi } from '../features/auth/auth.api.js'
import { getAccessToken } from '../services/tokenStore.js'
import { testUser, deferred } from './helpers.jsx'

vi.mock('../features/auth/auth.api.js', () => ({ authApi: {
  refresh: vi.fn(), login: vi.fn(), logout: vi.fn(), me: vi.fn(),
} }))
function response(config, status = 200, data = { success: true, data: {} }, headers = {}) {
  const result = { config, status, data, headers, statusText: String(status) }
  if (status >= 400) throw new AxiosError('Test HTTP failure', 'ERR_BAD_RESPONSE', config, {}, result)
  return result
}
beforeEach(async () => {
  vi.resetAllMocks()
  authSession.clearSession({ suspend: false, share: false })
  authApi.login.mockResolvedValue({ user: testUser, accessToken: 'test-only-old', expiresIn: 900 })
  authApi.refresh.mockResolvedValue({ accessToken: 'test-only-new', expiresIn: 900 })
  authApi.logout.mockResolvedValue()
  await authSession.login({})
})
describe('authenticated API transport', () => {
  it('attaches in-memory bearer credentials and the CSRF header without setting Origin', async () => {
    apiClient.defaults.adapter = vi.fn(async (config) => {
      expect(config.headers.get('Authorization')).toBe('Bearer test-only-old')
      expect(config.headers.get('X-FlowPilot-CSRF')).toBe('1')
      expect(config.headers.get('Origin')).toBeUndefined()
      expect(config.withCredentials).toBe(true)
      return response(config)
    })
    await apiClient.patch('/users/me', { name: 'Updated Name' })
  })
  it('coordinates concurrent expired requests through one refresh and replays each once', async () => {
    const pending = deferred()
    authApi.refresh.mockReturnValue(pending.promise)
    apiClient.defaults.adapter = vi.fn(async (config) => config.headers.get('Authorization') === 'Bearer test-only-old'
      ? response(config, 401, { code: 'ACCESS_TOKEN_EXPIRED' }) : response(config))
    const requests = [apiClient.get('/auth/me'), apiClient.get('/auth/me'), apiClient.get('/auth/me')]
    await waitFor(() => expect(authApi.refresh).toHaveBeenCalledOnce())
    pending.resolve({ accessToken: 'test-only-new', expiresIn: 900 })
    await Promise.all(requests)
    expect(apiClient.defaults.adapter).toHaveBeenCalledTimes(6)
    expect(authApi.refresh).toHaveBeenCalledOnce()
  })
  it('does not rotate again for a late response sent with the previous access token', async () => {
    const late = deferred()
    apiClient.defaults.adapter = vi.fn(async (config) => {
      if (config.headers.get('Authorization') === 'Bearer test-only-new') return response(config)
      if (config.params?.late) await late.promise
      return response(config, 401, { code: 'ACCESS_TOKEN_EXPIRED' })
    })
    const second = apiClient.get('/auth/me', { params: { late: true } })
    await apiClient.get('/auth/me')
    late.resolve()
    await second
    expect(authApi.refresh).toHaveBeenCalledOnce()
  })
  it('limits every request to one expiration replay', async () => {
    apiClient.defaults.adapter = vi.fn(async (config) => response(config, 401, { code: 'ACCESS_TOKEN_EXPIRED' }))
    await expect(apiClient.get('/auth/me')).rejects.toMatchObject({ code: 'ACCESS_TOKEN_EXPIRED' })
    expect(authApi.refresh).toHaveBeenCalledOnce()
    expect(apiClient.defaults.adapter).toHaveBeenCalledTimes(2)
  })
  it('does not replay arbitrary mutations after expiration or ambiguous network errors', async () => {
    apiClient.defaults.adapter = vi.fn(async (config) => response(config, 401, { code: 'ACCESS_TOKEN_EXPIRED' }))
    await expect(apiClient.post('/future-operation', {})).rejects.toMatchObject({ code: 'ACCESS_TOKEN_EXPIRED' })
    expect(authApi.refresh).not.toHaveBeenCalled()
    expect(apiClient.defaults.adapter).toHaveBeenCalledOnce()
    apiClient.defaults.adapter = vi.fn(async (config) => { throw new AxiosError('Test network failure', 'ERR_NETWORK', config) })
    await expect(apiClient.patch('/users/me', {}, { authRetrySafe: true })).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
    expect(apiClient.defaults.adapter).toHaveBeenCalledOnce()
  })
  it('allows an opted-in mutation to replay after an authentication middleware rejection', async () => {
    let applied = 0
    apiClient.defaults.adapter = vi.fn(async (config) => {
      if (config.headers.get('Authorization') === 'Bearer test-only-old') return response(config, 401, { code: 'ACCESS_TOKEN_EXPIRED' })
      applied++
      return response(config)
    })
    await apiClient.patch('/users/me', { name: 'Updated Name' }, { authRetrySafe: true })
    expect(applied).toBe(1)
    expect(authApi.refresh).toHaveBeenCalledOnce()
  })
  it('never refreshes ordinary forbidden responses', async () => {
    apiClient.defaults.adapter = vi.fn(async (config) => response(config, 403, { code: 'FORBIDDEN' }))
    await expect(apiClient.get('/admin/users')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' })
    expect(authApi.refresh).not.toHaveBeenCalled()
    expect(authSession.getSnapshot().status).toBe('AUTHENTICATED')
  })
  it.each([['SESSION_REVOKED', 401], ['ACCOUNT_DISABLED', 403]])('clears authentication for %s without refreshing', async (code, status) => {
    apiClient.defaults.adapter = vi.fn(async (config) => response(config, status, { code }))
    await expect(apiClient.get('/auth/me')).rejects.toMatchObject({ code })
    expect(authApi.refresh).not.toHaveBeenCalled()
    expect(getAccessToken()).toBeNull()
    expect(authSession.getSnapshot().user).toBeNull()
  })
  it('rejects stale private responses after logout', async () => {
    const pending = deferred()
    apiClient.defaults.adapter = vi.fn(async (config) => { await pending.promise; return response(config) })
    const request = apiClient.get('/auth/me')
    const rejected = expect(request).rejects.toMatchObject({ code: 'AUTH_SUPERSEDED' })
    await waitFor(() => expect(apiClient.defaults.adapter).toHaveBeenCalledOnce())
    await authSession.logout()
    pending.resolve()
    await rejected
  })
  it('does not intercept or retry the authentication transport', async () => {
    authClient.defaults.adapter = vi.fn(async (config) => response(config, 401, { code: 'INVALID_CREDENTIALS' }))
    await expect(authClient.post('/auth/login', {})).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', status: 401 })
    expect(authClient.defaults.adapter).toHaveBeenCalledOnce()
    expect(authApi.refresh).not.toHaveBeenCalled()
  })
  it('preserves validation fields, request IDs and Retry-After without raw Axios errors', async () => {
    authClient.defaults.adapter = vi.fn(async (config) => response(config, 429,
      { code: 'RATE_LIMIT_EXCEEDED', errors: [{ field: 'body.email', message: 'Check email.' }], requestId: 'test-request' }, { 'retry-after': '45' }))
    await expect(authClient.post('/auth/forgot-password', {})).rejects.toMatchObject({
      name: 'ApiClientError', status: 429, code: 'RATE_LIMIT_EXCEEDED', retryAfter: 45,
      errors: [{ field: 'body.email', message: 'Check email.' }], requestId: 'test-request',
    })
  })
  it('clears the account and rejects waiting requests consistently when refresh is revoked', async () => {
    authApi.refresh.mockRejectedValue(new ApiClientError('Session ended.', { status: 401, code: 'SESSION_REVOKED' }))
    apiClient.defaults.adapter = vi.fn(async (config) => response(config, 401, { code: 'ACCESS_TOKEN_EXPIRED' }))
    const results = await Promise.allSettled([apiClient.get('/auth/me'), apiClient.get('/auth/me')])
    expect(results.every((result) => result.status === 'rejected' && result.reason.code === 'SESSION_REVOKED')).toBe(true)
    expect(authApi.refresh).toHaveBeenCalledOnce()
    expect(getAccessToken()).toBeNull()
    expect(authSession.getSnapshot().status).toBe('UNAUTHENTICATED')
  })
  it('refuses absolute or protocol-relative destinations before attaching credentials', async () => {
    apiClient.defaults.adapter = vi.fn(async (config) => response(config))
    for (const path of ['https://untrusted.example/api', '//untrusted.example/api']) {
      await expect(apiClient.get(path)).rejects.toMatchObject({ code: 'INVALID_REQUEST' })
    }
    expect(apiClient.defaults.adapter).not.toHaveBeenCalled()
  })
  it('preserves cancellation without clearing the active account', async () => {
    apiClient.defaults.adapter = vi.fn(async () => { throw new CanceledError() })
    await expect(apiClient.get('/auth/me')).rejects.toMatchObject({ code: 'ERR_CANCELED' })
    expect(authSession.getSnapshot().status).toBe('AUTHENTICATED')
  })
})
