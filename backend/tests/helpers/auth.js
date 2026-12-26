import { randomUUID } from 'node:crypto'
import request from 'supertest'
import app from '../../src/app.js'
import { register } from '../../src/services/auth/auth.service.js'
import { User } from '../../src/models/User.js'
import { ROLES } from '../../src/constants/roles.js'
import { authConfig } from '../../src/config/auth.js'

export const testPassword = 'test-only-password-123'
export const uniqueEmail = () => randomUUID() + '@example.test'
export async function account({ role = ROLES.USER, name = 'Test User', email = uniqueEmail() } = {}) {
  const result = await register({ name, email, password: testPassword }, { userAgent: 'FlowPilot integration test' })
  if (role !== ROLES.USER) {
    await User.updateOne({ _id: result.user.id }, { $set: { role } })
    result.user.role = role
  }
  return result
}
export const api = request(app)
export function mutation(method, path, { token, cookie } = {}) {
  let call = api[method](path).set('X-FlowPilot-CSRF', '1').set('Origin', 'http://localhost:5173')
  if (token) call = call.set('Authorization', 'Bearer ' + token)
  if (cookie) call = call.set('Cookie', authConfig.cookieName + '=' + cookie)
  return call
}
export const protectedGet = (path, token) => api.get(path).set('Authorization', 'Bearer ' + token)
export const cookieToken = (response) => response.headers['set-cookie']?.find((cookie) => cookie.startsWith(authConfig.cookieName + '='))
  ?.split(';')[0].slice(authConfig.cookieName.length + 1)
