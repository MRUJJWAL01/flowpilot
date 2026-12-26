import { beforeEach, describe, expect, it, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import { authApi } from '../features/auth/auth.api.js'
import { env } from '../config/env.js'
import { authSession } from '../services/authSession.service.js'
import { getAccessToken, setAccessToken } from '../services/tokenStore.js'
import { ApiClientError } from '../api/apiErrors.js'
import { queryClient } from '../providers/queryClient.js'
import { testUser, deferred } from './helpers.jsx'

vi.mock('../features/auth/auth.api.js', () => ({ authApi: {
  refresh: vi.fn(), me: vi.fn(), login: vi.fn(), register: vi.fn(),
  logout: vi.fn(), logoutAll: vi.fn(), resetPassword: vi.fn(),
} }))
const credentials = { accessToken: 'test-only-access', expiresIn: 900, user: testUser }
beforeEach(() => {
  vi.resetAllMocks()
  authSession.clearSession({ share: false, suspend: false })
  authApi.refresh.mockResolvedValue({ accessToken: 'test-only-renewed', expiresIn: 900 })
  authApi.me.mockResolvedValue(testUser)
  authApi.login.mockResolvedValue(credentials)
  authApi.register.mockResolvedValue(credentials)
  authApi.logout.mockResolvedValue()
  authApi.logoutAll.mockResolvedValue()
  authApi.resetPassword.mockResolvedValue()
})

describe('authoritative authentication session', () => {
  it('restores through refresh and the current-user response', async () => {
    await authSession.restoreSession({ force: true })
    expect(authApi.refresh).toHaveBeenCalledOnce()
    expect(authApi.me).toHaveBeenCalledWith('test-only-renewed')
    expect(authSession.getSnapshot()).toMatchObject({ status: 'AUTHENTICATED', user: testUser })
    expect(getAccessToken()).toBe('test-only-renewed')
  })
  it('treats an absent refresh session as signed out', async () => {
    authApi.refresh.mockRejectedValue(new ApiClientError('Sign in to continue.', { status: 401, code: 'INVALID_REFRESH_TOKEN' }))
    await authSession.restoreSession({ force: true })
    expect(authSession.getSnapshot().status).toBe('UNAUTHENTICATED')
    expect(authApi.me).not.toHaveBeenCalled()
    expect(getAccessToken()).toBeNull()
  })
  it('retains a recoverable error after a temporary failure and retries only explicitly', async () => {
    authApi.refresh.mockRejectedValueOnce(new ApiClientError('Unable to connect.', { code: 'NETWORK_ERROR' }))
    await authSession.restoreSession({ force: true })
    expect(authSession.getSnapshot().status).toBe('ERROR')
    expect(authApi.refresh).toHaveBeenCalledOnce()
    await authSession.retrySessionRestoration()
    expect(authApi.refresh).toHaveBeenCalledTimes(2)
    expect(authSession.getSnapshot().status).toBe('AUTHENTICATED')
  })
  it('reuses the access credential when only current-user loading failed', async () => {
    setAccessToken('test-only-existing')
    authApi.me.mockRejectedValueOnce(new ApiClientError('Unable to connect.', { code: 'NETWORK_ERROR' }))
    await authSession.restoreSession({ force: true })
    expect(authSession.getSnapshot().status).toBe('ERROR')
    expect(getAccessToken()).toBe('test-only-existing')
    await authSession.retrySessionRestoration()
    expect(authApi.refresh).not.toHaveBeenCalled()
    expect(authSession.getSnapshot().status).toBe('AUTHENTICATED')
  })
  it('shares one refresh promise among concurrent callers', async () => {
    const pending = deferred()
    authApi.refresh.mockReturnValue(pending.promise)
    const requests = [authSession.refreshSession(), authSession.refreshSession(), authSession.refreshSession()]
    await waitFor(() => expect(authApi.refresh).toHaveBeenCalledOnce())
    pending.resolve({ accessToken: 'test-only-fresh', expiresIn: 900 })
    expect(await Promise.all(requests)).toEqual(Array(3).fill('test-only-fresh'))
  })
  it('acquires the browser lock before sending refresh', async () => {
    const gate = deferred()
    const request = vi.fn((name, options, action) => gate.promise.then(action))
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
    try {
      const pending = authSession.refreshSession()
      await waitFor(() => expect(request).toHaveBeenCalledOnce())
      expect(authApi.refresh).not.toHaveBeenCalled()
      gate.resolve()
      await pending
      expect(authApi.refresh).toHaveBeenCalledOnce()
      expect(request.mock.calls[0].slice(0, 2)).toEqual(['flowpilot:auth-cookie', expect.objectContaining({ mode: 'exclusive', signal: expect.any(AbortSignal) })])
    } finally { delete navigator.locks }
  })
  it('bounds a blocked cross-tab lock wait without sending a refresh', async () => {
    vi.useFakeTimers()
    const request = vi.fn((name, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Test lock timeout', 'AbortError')), { once: true })
    }))
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
    try {
      const pending = authSession.refreshSession()
      const rejected = expect(pending).rejects.toMatchObject({ code: 'AUTH_LOCK_TIMEOUT' })
      await vi.advanceTimersByTimeAsync(env.apiTimeoutMs + 1)
      await rejected
      expect(authApi.refresh).not.toHaveBeenCalled()
      expect(authSession.getSnapshot().status).toBe('ERROR')
    } finally { vi.useRealTimers(); delete navigator.locks }
  })
  it('keeps server sign-out recovery visible when a browser lock times out', async () => {
    await authSession.login({})
    vi.useFakeTimers()
    const request = vi.fn((name, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Test lock timeout', 'AbortError')), { once: true })
    }))
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
    try {
      const pending = authSession.logout()
      const rejected = expect(pending).rejects.toMatchObject({ code: 'AUTH_LOCK_TIMEOUT' })
      await vi.advanceTimersByTimeAsync(env.apiTimeoutMs + 1)
      await rejected
      expect(authApi.logout).not.toHaveBeenCalled()
      expect(getAccessToken()).toBeNull()
      expect(authSession.getSnapshot()).toMatchObject({ status: 'UNAUTHENTICATED', logoutError: { code: 'AUTH_LOCK_TIMEOUT' } })
    } finally { vi.useRealTimers(); delete navigator.locks }
  })
  it('falls back to the local queue when browser locking is denied before acquisition', async () => {
    const request = vi.fn().mockRejectedValue(new DOMException('Test unavailable lock', 'SecurityError'))
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
    try {
      await authSession.refreshSession()
      expect(authApi.refresh).toHaveBeenCalledOnce()
      expect(getAccessToken()).toBe('test-only-renewed')
    } finally { delete navigator.locks }
  })
  it('cannot restore credentials when refresh completes after sign-out begins', async () => {
    await authSession.login({})
    const pending = deferred()
    authApi.refresh.mockReturnValue(pending.promise)
    const refreshing = authSession.refreshSession()
    const rejected = expect(refreshing).rejects.toMatchObject({ code: 'AUTH_SUPERSEDED' })
    await waitFor(() => expect(authApi.refresh).toHaveBeenCalledOnce())
    const logout = authSession.logout()
    expect(getAccessToken()).toBeNull()
    expect(authSession.getSnapshot().status).toBe('UNAUTHENTICATED')
    pending.resolve({ accessToken: 'test-only-stale-result', expiresIn: 900 })
    await rejected
    await logout
    expect(authApi.logout).toHaveBeenCalledOnce()
    expect(getAccessToken()).toBeNull()
    expect(authSession.getSnapshot().user).toBeNull()
  })
  it('distinguishes local cleanup from unconfirmed server sign-out and provides explicit retry', async () => {
    await authSession.login({})
    authApi.logout.mockRejectedValueOnce(new ApiClientError('Unable to connect.', { code: 'NETWORK_ERROR' }))
    await expect(authSession.logout()).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
    expect(authSession.getSnapshot()).toMatchObject({ status: 'UNAUTHENTICATED', logoutError: { code: 'NETWORK_ERROR' } })
    expect(getAccessToken()).toBeNull()
    await authSession.restoreSession({ force: true })
    expect(authApi.refresh).not.toHaveBeenCalled()
    await authSession.retryLogout()
    expect(authApi.logout).toHaveBeenCalledTimes(2)
    expect(authSession.getSnapshot().logoutError).toBeNull()
  })
  it('clears private caches on sign-out and account switching', async () => {
    await authSession.login({})
    queryClient.setQueryData(['private', testUser.id], { privateValue: true })
    await authSession.logout()
    expect(queryClient.getQueryData(['private', testUser.id])).toBeUndefined()
  })
  it('renews an expired credential solely to complete logout-all without restoring client state', async () => {
    await authSession.login({})
    authApi.logoutAll.mockRejectedValueOnce(new ApiClientError('Expired', { status: 401, code: 'ACCESS_TOKEN_EXPIRED' }))
    await authSession.logoutAll()
    expect(authApi.logoutAll).toHaveBeenCalledTimes(2)
    expect(authApi.refresh).toHaveBeenCalledOnce()
    expect(getAccessToken()).toBeNull()
    expect(authSession.getSnapshot().notice).toBe('Signed out of all sessions.')
  })
  it('broadcasts events without credentials and handles another tab signing out', async () => {
    const channels = []
    class Channel {
      constructor() { channels.push(this) }
      postMessage = vi.fn()
      close = vi.fn()
    }
    vi.stubGlobal('BroadcastChannel', Channel)
    const stop = authSession.startCoordination()
    await authSession.login({})
    const channel = channels[0]
    expect(channel.postMessage).toHaveBeenCalledWith({ type: 'SESSION_CHANGED', source: expect.any(String) })
    expect(JSON.stringify(channel.postMessage.mock.calls)).not.toContain(credentials.accessToken)
    channel.onmessage({ data: { type: 'SIGNED_OUT', source: 'another-tab' } })
    expect(authSession.getSnapshot().status).toBe('UNAUTHENTICATED')
    expect(getAccessToken()).toBeNull()
    stop()
    expect(channel.onmessage).toBeNull()
    expect(channel.close).toHaveBeenCalledOnce()
  })
  it('rechecks the cookie session after login in another tab', async () => {
    let active
    class Channel {
      constructor() { active = this }
      postMessage() {}
      close() {}
    }
    vi.stubGlobal('BroadcastChannel', Channel)
    const stop = authSession.startCoordination()
    active.onmessage({ data: { type: 'SESSION_CHANGED', source: 'another-tab' } })
    await waitFor(() => expect(authSession.getSnapshot().status).toBe('AUTHENTICATED'))
    expect(authApi.me).toHaveBeenCalledOnce()
    stop()
  })
  it('does not persist credentials in browser storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    await authSession.login({})
    await authSession.refreshSession()
    await authSession.logout()
    expect(setItem).not.toHaveBeenCalled()
  })
})
