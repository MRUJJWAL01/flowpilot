import { env } from '../config/env.js'
import { AUTH_STATUS, AUTH_LOCK, AUTH_CHANNEL } from '../constants/auth.js'
import { authApi } from '../features/auth/auth.api.js'
import { getAccessToken, setAccessToken, clearAccessToken } from './tokenStore.js'
import { ApiClientError, isAuthFailure, isCancelled, supersededError } from '../api/apiErrors.js'
import { queryClient } from '../providers/queryClient.js'
import { logs } from '../utils/logs.js'

let state = Object.freeze({ status: AUTH_STATUS.INITIALIZING, user: null, authError: null, notice: null, logoutError: null })
let epoch = 0
let initialized = false
let blocked = false
let refreshJob = null
let restoreJob = null
let signInJob = null
let logoutJob = null
let pendingLogout = null
let cookieQueue = Promise.resolve()
let channel = null
const listeners = new Set()
const source = crypto.randomUUID()

function publish(next) {
  state = Object.freeze({ ...state, ...next })
  listeners.forEach((listener) => listener())
}
function clearPrivateData() {
  void queryClient.cancelQueries()
  queryClient.clear()
}
function broadcast(type) {
  try { channel?.postMessage({ type, source }) } catch { logs.error('Account event could not be shared') }
}
function assertCurrent(expected) {
  if (expected !== epoch) throw supersededError()
}
async function acquireBrowserLock(action) {
  if (!navigator.locks?.request) return action()
  const controller = new AbortController()
  let started = false
  const timer = setTimeout(() => controller.abort(), env.apiTimeoutMs)
  try {
    return await navigator.locks.request(AUTH_LOCK, { mode: 'exclusive', signal: controller.signal }, () => {
      started = true
      clearTimeout(timer)
      return action()
    })
  } catch (error) {
    if (!started && ['SecurityError', 'NotSupportedError'].includes(error.name)) {
      logs.error('Browser session locking is unavailable; using the local queue')
      return action()
    }
    if (!started && error.name === 'AbortError') {
      throw new ApiClientError('Another tab is updating your session. Try again.', { code: 'AUTH_LOCK_TIMEOUT' })
    }
    throw error
  } finally { clearTimeout(timer) }
}
function withCookieLock(action) {
  const run = cookieQueue.then(() => acquireBrowserLock(action))
  cookieQueue = run.then(() => undefined, () => undefined)
  return run
}
function clearSession({ notice = null, share = true, suspend = true } = {}) {
  epoch++
  blocked = suspend
  clearAccessToken()
  clearPrivateData()
  publish({ status: AUTH_STATUS.UNAUTHENTICATED, user: null, authError: null, notice, logoutError: null })
  if (share) broadcast('SIGNED_OUT')
  logs.info('Local authentication cleared')
}
function invalidate(error) {
  clearSession({ notice: error?.message || 'Your session has ended. Sign in again.' })
}
function acceptUser(user, expected) {
  assertCurrent(expected)
  publish({ status: AUTH_STATUS.AUTHENTICATED, user, authError: null, notice: null, logoutError: null })
}
function connectionFailure(error, expected) {
  if (expected === epoch && !isCancelled(error)) {
    publish({ status: AUTH_STATUS.ERROR, user: null, authError: error })
    logs.error('Session verification could not complete', error)
  }
}

function refreshSession({ expectedToken, expectedEpoch = epoch } = {}) {
  if (expectedEpoch !== epoch || blocked) return Promise.reject(supersededError())
  if (expectedToken && getAccessToken() && getAccessToken() !== expectedToken) return Promise.resolve(getAccessToken())
  if (refreshJob?.epoch === expectedEpoch) return refreshJob.promise
  const hadUser = !!state.user
  const job = { epoch: expectedEpoch }
  job.promise = withCookieLock(async () => {
    assertCurrent(expectedEpoch)
    if (blocked) throw supersededError()
    // A queued request must recheck the token after acquiring the lock.
    if (expectedToken && getAccessToken() && getAccessToken() !== expectedToken) return getAccessToken()
    const response = await authApi.refresh()
    assertCurrent(expectedEpoch)
    if (blocked) throw supersededError()
    setAccessToken(response.accessToken)
    logs.info('Access credential renewed')
    return response.accessToken
  }).catch((error) => {
    if (expectedEpoch === epoch && isAuthFailure(error)) {
      clearSession({ notice: hadUser ? 'Your session has ended. Sign in again.' : null })
    } else connectionFailure(error, expectedEpoch)
    throw error
  }).finally(() => { if (refreshJob === job) refreshJob = null })
  refreshJob = job
  return job.promise
}

function restoreSession({ force = false } = {}) {
  if (restoreJob?.epoch === epoch) return restoreJob.promise
  if (blocked || (initialized && !force)) return Promise.resolve(state.user)
  initialized = true
  const expected = epoch
  publish({ status: AUTH_STATUS.INITIALIZING, authError: null })
  const job = { epoch: expected }
  job.promise = (async () => {
    try {
      let token = getAccessToken() || await refreshSession({ expectedEpoch: expected })
      let user
      try { user = await authApi.me(token) } catch (error) {
        if (error.code !== 'ACCESS_TOKEN_EXPIRED') throw error
        token = await refreshSession({ expectedToken: token, expectedEpoch: expected })
        user = await authApi.me(token)
      }
      acceptUser(user, expected)
      logs.info('Account session restored')
      return user
    } catch (error) {
      if (expected !== epoch || isCancelled(error)) return null
      if (isAuthFailure(error)) clearSession({ notice: null })
      else connectionFailure(error, expected)
      return null
    }
  })().finally(() => { if (restoreJob === job) restoreJob = null })
  restoreJob = job
  return job.promise
}

function signIn(method, input) {
  if (signInJob) return Promise.reject(new ApiClientError('A sign-in request is already running.', { code: 'REQUEST_IN_PROGRESS' }))
  clearSession({ share: false, suspend: false })
  pendingLogout = null
  initialized = true
  const expected = epoch
  const job = withCookieLock(async () => {
    assertCurrent(expected)
    const response = await authApi[method](input)
    assertCurrent(expected)
    setAccessToken(response.accessToken)
    acceptUser(response.user, expected)
    broadcast('SESSION_CHANGED')
    logs.info('Account signed in')
    return response.user
  }).finally(() => { if (signInJob === job) signInJob = null })
  signInJob = job
  return job
}

function revokeSessions(all, retry = false) {
  if (logoutJob) return logoutJob
  const retained = retry ? pendingLogout : { all, token: getAccessToken() }
  if (!retained) return Promise.resolve()
  pendingLogout = retained
  clearSession({ notice: null })
  const expected = epoch
  const job = withCookieLock(async () => {
    assertCurrent(expected)
    if (retained.all) {
      try { await authApi.logoutAll(retained.token) } catch (error) {
        if (error.code !== 'ACCESS_TOKEN_EXPIRED') throw error
        // Authentication middleware rejected the request before any mutation.
        const replacement = await authApi.refresh()
        assertCurrent(expected)
        await authApi.logoutAll(replacement.accessToken)
      }
    } else await authApi.logout(retained.token)
    assertCurrent(expected)
    pendingLogout = null
    publish({ notice: retained.all ? 'Signed out of all sessions.' : null, logoutError: null })
    logs.info('Server sign-out confirmed')
  }).catch((error) => {
    if (expected === epoch && !isCancelled(error)) {
      publish({ logoutError: error, notice: null })
      logs.error('Server sign-out was not confirmed', error)
    }
    throw error
  }).finally(() => { if (logoutJob === job) logoutJob = null })
  logoutJob = job
  return job
}

async function resetPassword(input) {
  const expected = epoch
  await withCookieLock(async () => {
    assertCurrent(expected)
    await authApi.resetPassword(input)
    assertCurrent(expected)
    clearSession({ notice: 'Password updated. Sign in with your new password.' })
  })
  logs.info('Account password reset completed')
}
function passwordChanged(expected) {
  assertCurrent(expected)
  clearSession({ notice: 'Password updated. Sign in with your new password.' })
}
function updateUser(user, expected = epoch, share = true) {
  assertCurrent(expected)
  acceptUser(user, expected)
  if (share) broadcast('PROFILE_CHANGED')
}
async function updateFromOtherTab() {
  const expected = epoch
  try {
    let token = getAccessToken()
    if (!token) return
    let user
    try { user = await authApi.me(token) } catch (error) {
      if (error.code !== 'ACCESS_TOKEN_EXPIRED') throw error
      token = await refreshSession({ expectedToken: token, expectedEpoch: expected })
      user = await authApi.me(token)
    }
    updateUser(user, expected, false)
  } catch (error) {
    if (expected === epoch && isAuthFailure(error)) invalidate(error)
    else if (!isCancelled(error)) logs.error('Account update could not be loaded', error)
  }
}
function startCoordination() {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  try {
    const activeChannel = new BroadcastChannel(AUTH_CHANNEL)
    channel = activeChannel
    activeChannel.onmessage = ({ data }) => {
      if (!data || data.source === source || typeof data.source !== 'string') return
      if (data.type === 'SIGNED_OUT') {
        pendingLogout = null
        clearSession({ share: false, notice: 'You were signed out in another tab.' })
      } else if (data.type === 'SESSION_CHANGED') {
        clearSession({ share: false, suspend: false })
        pendingLogout = null
        void restoreSession({ force: true })
      } else if (data.type === 'PROFILE_CHANGED' && state.status === AUTH_STATUS.AUTHENTICATED) {
        void updateFromOtherTab()
      }
    }
    return () => {
      activeChannel.onmessage = null
      activeChannel.close()
      if (channel === activeChannel) channel = null
    }
  } catch {
    logs.error('Cross-tab account events are unavailable')
    return () => {}
  }
}

export const authSession = {
  subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
  getSnapshot: () => state,
  getEpoch: () => epoch,
  startCoordination, restoreSession, refreshSession,
  retrySessionRestoration: () => restoreSession({ force: true }),
  login: (input) => signIn('login', input),
  register: (input) => signIn('register', input),
  logout: () => revokeSessions(false),
  logoutAll: () => revokeSessions(true),
  retryLogout: () => revokeSessions(false, true),
  invalidate, clearSession, updateUser, passwordChanged, resetPassword,
}
