import axios from 'axios'
import { env } from '../config/env.js'
import { logs } from '../utils/logs.js'

export class ApiClientError extends Error {
  constructor(message, { status = null, code = 'REQUEST_FAILED', errors = [], requestId = null, isNetworkError = false } = {}) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
    this.errors = errors
    this.requestId = requestId
    this.isNetworkError = isNetworkError
  }
}

export const apiClient = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: env.apiTimeoutMs,
  withCredentials: true,
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
})

apiClient.interceptors.response.use(
  (response) => {
    logs.info('API request completed', { status: response.status, requestId: response.headers['x-request-id'] })
    return response
  },
  (error) => {
    if (axios.isCancel(error)) return Promise.reject(error)
    const response = error.response
    const body = response?.data
    const timeout = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
    const normalized = new ApiClientError(
      response
        ? (typeof body?.message === 'string' ? body.message : 'The API could not complete the request.')
        : (timeout ? 'The API request timed out. Please try again.' : 'Unable to reach the API. Please try again.'),
      {
        status: response?.status ?? null,
        code: typeof body?.code === 'string' ? body.code : (response ? 'HTTP_ERROR' : timeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR'),
        errors: Array.isArray(body?.errors) ? body.errors : [],
        requestId: body?.requestId ?? response?.headers['x-request-id'] ?? null,
        isNetworkError: !response,
      },
    )
    logs.error('API request failed', { status: normalized.status, code: normalized.code, requestId: normalized.requestId })
    return Promise.reject(normalized)
  },
)
