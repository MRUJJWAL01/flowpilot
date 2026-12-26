import { ApiResponse } from '../utils/ApiResponse.js'
import { authConfig } from '../config/auth.js'
import { setRefreshCookie, clearRefreshCookie } from '../utils/cookie.js'
import { rotateSession, logoutSession } from '../services/auth/session.service.js'
import * as authService from '../services/auth/auth.service.js'
import * as recovery from '../services/auth/recovery.service.js'

function respondWithSession(res, result, status, message) {
  setRefreshCookie(res, result.refreshToken, result.expiresAt)
  res.status(status).json(new ApiResponse({
    user: result.user, accessToken: result.accessToken, expiresIn: authConfig.accessSeconds,
  }, message))
}
export async function register(req, res) {
  const result = await authService.register(req.validated.body, { userAgent: req.get('User-Agent') })
  respondWithSession(res, result, 201, 'Account created successfully')
}
export async function login(req, res) {
  const result = await authService.login(req.validated.body, { userAgent: req.get('User-Agent') })
  respondWithSession(res, result, 200, 'Logged in successfully')
}
export async function refresh(req, res) {
  try {
    const session = await rotateSession(req.cookies[authConfig.cookieName])
    setRefreshCookie(res, session.refreshToken, session.expiresAt)
    res.json(new ApiResponse({ accessToken: session.accessToken, expiresIn: authConfig.accessSeconds }, 'Session refreshed'))
  } catch (error) {
    if ([401, 403].includes(error.statusCode)) clearRefreshCookie(res)
    throw error
  }
}
export async function logout(req, res) {
  try {
    await logoutSession({ refreshToken: req.cookies[authConfig.cookieName], authorization: req.get('Authorization') })
  } finally {
    clearRefreshCookie(res)
  }
  res.json(new ApiResponse({}, 'Logged out successfully'))
}
export async function logoutAll(req, res) {
  await recovery.logoutAll(req.auth)
  clearRefreshCookie(res)
  res.json(new ApiResponse({}, 'Logged out from all sessions'))
}
export async function forgotPassword(req, res) {
  await recovery.forgotPassword(req.validated.body.email)
  res.json(new ApiResponse({}, 'If the account exists, password reset instructions will be sent.'))
}
export async function resetPassword(req, res) {
  await recovery.resetPassword(req.validated.body)
  clearRefreshCookie(res)
  res.json(new ApiResponse({}, 'Password reset successfully. Please log in again.'))
}
export async function changePassword(req, res) {
  await recovery.changePassword(req.auth, req.validated.body)
  clearRefreshCookie(res)
  res.json(new ApiResponse({}, 'Password changed successfully. Please log in again.'))
}
