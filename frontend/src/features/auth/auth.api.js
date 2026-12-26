import { z } from 'zod'
import { authClient } from '../../api/authClient.js'
import { ApiClientError } from '../../api/apiErrors.js'
import { logs } from '../../utils/logs.js'

const userSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/i), name: z.string(), email: z.email(),
  role: z.enum(['USER', 'ADMIN']), status: z.literal('ACTIVE'), createdAt: z.iso.datetime(),
})
const credentials = z.object({ accessToken: z.string().min(1), expiresIn: z.number().positive() })
const sessionSchema = credentials.extend({ user: userSchema })
const profileSchema = z.object({ user: userSchema })
export function parseApiData(response, schema) {
  const parsed = schema.safeParse(response.data?.data)
  if (response.data?.success !== true || !parsed.success) {
    logs.error('Unexpected account response', { status: response.status })
    throw new ApiClientError('Unable to load your account. Please try again.', { code: 'INVALID_RESPONSE', status: response.status })
  }
  return parsed.data
}
const bearer = (token) => ({ headers: { Authorization: 'Bearer ' + token } })
export const authApi = {
  login: async (input) => parseApiData(await authClient.post('/auth/login', input), sessionSchema),
  register: async (input) => parseApiData(await authClient.post('/auth/register', input), sessionSchema),
  refresh: async () => parseApiData(await authClient.post('/auth/refresh', {}), credentials),
  me: async (token) => parseApiData(await authClient.get('/auth/me', bearer(token)), profileSchema).user,
  logout: async (token) => { await authClient.post('/auth/logout', {}, token ? bearer(token) : {}) },
  logoutAll: async (token) => { await authClient.post('/auth/logout-all', {}, bearer(token)) },
  forgotPassword: async (input) => { await authClient.post('/auth/forgot-password', input) },
  resetPassword: async (input) => { await authClient.post('/auth/reset-password', input) },
}
export { userSchema }
