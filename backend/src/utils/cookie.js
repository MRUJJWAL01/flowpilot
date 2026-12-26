import { authConfig } from '../config/auth.js'

export function refreshCookieOptions() {
  return { httpOnly: true, secure: authConfig.cookieSecure, sameSite: authConfig.cookieSameSite, path: '/api/v1/auth' }
}
export function setRefreshCookie(res, token, expiresAt) {
  res.cookie(authConfig.cookieName, token, { ...refreshCookieOptions(), maxAge: Math.max(0, expiresAt.getTime() - Date.now()) })
}
export function clearRefreshCookie(res) {
  res.clearCookie(authConfig.cookieName, refreshCookieOptions())
}
