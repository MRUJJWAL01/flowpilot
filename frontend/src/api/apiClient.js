import { createTransport } from './authClient.js'
import { normalizeApiError, isAuthFailure, isCancelled, supersededError } from './apiErrors.js'
import { authSession } from '../services/authSession.service.js'
import { getAccessToken } from '../services/tokenStore.js'
import { logs } from '../utils/logs.js'

export { ApiClientError } from './apiErrors.js'
export const apiClient = createTransport()

apiClient.interceptors.request.use((config) => {
  config._authEpoch ??= authSession.getEpoch()
  if (config._authEpoch !== authSession.getEpoch()) throw supersededError()
  const token = getAccessToken()
  config._accessToken = token
  if (token) config.headers.set('Authorization', 'Bearer ' + token)
  else config.headers.delete('Authorization')
  return config
})
apiClient.interceptors.response.use((response) => {
  if (response.config._authEpoch !== authSession.getEpoch()) throw supersededError()
  logs.info('API request completed', { status: response.status, requestId: response.headers['x-request-id'] })
  return response
}, async (error) => {
  if (isCancelled(error)) return Promise.reject(error)
  const config = error.config
  const normalized = normalizeApiError(error)
  if (config && config._authEpoch !== authSession.getEpoch()) throw supersededError()
  const safeMethod = ['get', 'head', 'options'].includes(config?.method?.toLowerCase())
  const canReplay = safeMethod || config?.authRetrySafe === true
  if (normalized.status === 401 && normalized.code === 'ACCESS_TOKEN_EXPIRED' &&
      config?._accessToken && !config._authRetried && canReplay) {
    await authSession.refreshSession({ expectedToken: config._accessToken, expectedEpoch: config._authEpoch })
    return apiClient.request({ ...config, _authRetried: true })
  }
  if (isAuthFailure(normalized)) authSession.invalidate(normalized)
  logs.error('API request failed', normalized)
  throw normalized
})
