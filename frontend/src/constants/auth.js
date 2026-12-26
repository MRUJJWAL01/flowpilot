export const AUTH_STATUS = Object.freeze({
  INITIALIZING: 'INITIALIZING', AUTHENTICATED: 'AUTHENTICATED',
  UNAUTHENTICATED: 'UNAUTHENTICATED', ERROR: 'ERROR',
})
export const AUTH_LOCK = 'flowpilot:auth-cookie'
export const AUTH_CHANNEL = 'flowpilot:auth-events'
export const CSRF_HEADER = 'X-FlowPilot-CSRF'
