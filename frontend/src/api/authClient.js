import axios from 'axios'
import { env } from '../config/env.js'
import { CSRF_HEADER } from '../constants/auth.js'
import { ApiClientError, normalizeApiError } from './apiErrors.js'
import { logs } from '../utils/logs.js'

export function createTransport() {
  const client = axios.create({
    baseURL: env.apiBaseUrl, timeout: env.apiTimeoutMs, withCredentials: true,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
  })
  client.interceptors.request.use((config) => {
    if (typeof config.url !== 'string' || !config.url.startsWith('/') || config.url.startsWith('//') || config.url.includes(String.fromCharCode(92)) || config.baseURL !== env.apiBaseUrl) {
      throw new ApiClientError('Unable to complete this request.', { code: 'INVALID_REQUEST' })
    }
    if (['post', 'put', 'patch', 'delete'].includes(config.method?.toLowerCase())) config.headers.set(CSRF_HEADER, '1')
    return config
  })
  return client
}

// This transport has no automatic refresh or retry interceptor.
export const authClient = createTransport()
authClient.interceptors.response.use((response) => {
  logs.info('Authentication request completed', { status: response.status, requestId: response.headers['x-request-id'] })
  return response
}, (error) => {
  const normalized = normalizeApiError(error)
  logs.error('Authentication request failed', normalized)
  return Promise.reject(normalized)
})
