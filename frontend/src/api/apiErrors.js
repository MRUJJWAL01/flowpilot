import axios from 'axios'

const messages = {
  INVALID_CREDENTIALS: 'Incorrect email or password.',
  EMAIL_ALREADY_REGISTERED: 'An account already exists with this email.',
  ACCOUNT_DISABLED: 'Your account is disabled.',
  INVALID_RESET_TOKEN: 'This reset link is invalid or has expired.',
  INVALID_CURRENT_PASSWORD: 'Your current password is incorrect.',
  PASSWORD_UNCHANGED: 'Choose a different password.',
  RATE_LIMIT_EXCEEDED: 'Too many requests. Please try again later.',
  REGISTRATION_SESSION_FAILED: 'Your account was created. Sign in to continue.',
  ACCESS_TOKEN_EXPIRED: 'Your session needs to be refreshed.',
  SESSION_REVOKED: 'Your session has ended. Sign in again.',
  SESSION_EXPIRED: 'Your session has expired. Sign in again.',
  TOKEN_REUSE_DETECTED: 'Your session has ended. Sign in again.',
  AUTH_REQUIRED: 'Sign in to continue.',
  INVALID_ACCESS_TOKEN: 'Your session has ended. Sign in again.',
  INVALID_REFRESH_TOKEN: 'Sign in to continue.',
  CSRF_VALIDATION_FAILED: 'Unable to verify this request. Reload the page and try again.',
  FORBIDDEN: 'You do not have access to this action.',
  PASSWORD_CHANGE_CONFLICT: 'Your password has changed. Sign in again.',
  AUTH_SUPERSEDED: 'Your session changed. Please try again.',
  BILLING_REQUIRES_REPLICA_SET: 'Billing needs a database configuration update. Contact the administrator.',
  BILLING_UNAVAILABLE: 'Billing is unavailable. Please retry this action.',
  IDEMPOTENCY_CONFLICT: 'This request key was already used with different details. Start a new request.',
  STALE_CHECKOUT: 'Your subscription changed. Select the plan again.',
  CHECKOUT_EXPIRED: 'This checkout expired. Select the plan again.',
  CHECKOUT_ALREADY_COMPLETED: 'This checkout has already finished. Your current plan has been refreshed.',
  PLAN_ALREADY_ACTIVE: 'This is already your current plan.',
}
const permanentCodes = new Set(['AUTH_REQUIRED', 'INVALID_ACCESS_TOKEN', 'INVALID_REFRESH_TOKEN',
  'SESSION_REVOKED', 'SESSION_EXPIRED', 'TOKEN_REUSE_DETECTED', 'ACCOUNT_DISABLED'])

export class ApiClientError extends Error {
  constructor(message, { status = null, code = 'REQUEST_FAILED', errors = [], requestId = null,
    isNetworkError = false, retryAfter = null } = {}) {
    super(message)
    this.name = 'ApiClientError'
    Object.assign(this, { status, code, errors, requestId, isNetworkError, retryAfter })
  }
}
export const isAuthFailure = (error) => permanentCodes.has(error?.code)
export const isCancelled = (error) => axios.isCancel(error) || ['AUTH_SUPERSEDED', 'ERR_CANCELED'].includes(error?.code)
export const supersededError = () => new ApiClientError(messages.AUTH_SUPERSEDED, { code: 'AUTH_SUPERSEDED' })

export function normalizeApiError(error) {
  if (error instanceof ApiClientError || axios.isCancel(error)) return error
  const response = error.response
  const data = response?.data
  const code = typeof data?.code === 'string' ? data.code : response ? 'HTTP_ERROR'
    : ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code) ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR'
  const rawRetry = response?.headers?.['retry-after']
  const retryAfter = rawRetry === undefined ? null : /^\d+$/.test(String(rawRetry))
    ? Number(rawRetry) : Math.max(0, Math.ceil((Date.parse(rawRetry) - Date.now()) / 1000))
  const message = messages[code] || (response?.status === 403 ? 'You do not have access to this action.'
    : response?.status === 404 ? 'The requested item was not found.'
    : response?.status === 409 ? 'This item changed. Reload and try again.'
    : response?.status === 429 ? messages.RATE_LIMIT_EXCEEDED
    : response?.status >= 500 ? 'Unable to complete the request. Please try again.'
    : code === 'REQUEST_TIMEOUT' ? 'The request timed out. Please try again.'
    : !response ? 'Unable to connect. Please try again.'
    : 'Check the information and try again.')
  return new ApiClientError(message, {
    status: response?.status ?? null, code,
    errors: Array.isArray(data?.errors) ? data.errors : [],
    requestId: data?.requestId ?? response?.headers?.['x-request-id'] ?? null,
    isNetworkError: !response,
    retryAfter: Number.isFinite(retryAfter) ? retryAfter : null,
  })
}
