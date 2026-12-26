import { ApiResponse } from '../utils/ApiResponse.js'
import { serializeUser, updateProfile } from '../services/users/user.service.js'

export function me(req, res) {
  res.json(new ApiResponse({ user: serializeUser(req.user) }, 'User profile retrieved'))
}
export async function updateMe(req, res) {
  const user = await updateProfile(req.auth, req.validated.body)
  res.json(new ApiResponse({ user }, 'User profile updated'))
}
