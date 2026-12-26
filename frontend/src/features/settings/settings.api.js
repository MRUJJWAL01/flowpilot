import { z } from 'zod'
import { apiClient } from '../../api/apiClient.js'
import { parseApiData, userSchema } from '../auth/auth.api.js'

export const settingsApi = {
  updateProfile: async (input) => parseApiData(await apiClient.patch('/users/me', input, { authRetrySafe: true }),
    z.object({ user: userSchema })).user,
  changePassword: async (input) => { await apiClient.post('/auth/change-password', input, { authRetrySafe: true }) },
}
