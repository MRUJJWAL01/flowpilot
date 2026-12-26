import { ApiResponse } from '../utils/ApiResponse.js'
import * as adminService from '../services/admin/admin.service.js'

export async function list(req, res) {
  const result = await adminService.listUsers(req.validated.query)
  res.json(new ApiResponse({ users: result.users }, 'Users retrieved', result.meta))
}
export async function detail(req, res) {
  const user = await adminService.getUser(req.validated.params.userId)
  res.json(new ApiResponse({ user }, 'User profile retrieved'))
}
export async function updateStatus(req, res) {
  const user = await adminService.changeAccountStatus(req.auth, req.validated.params.userId, req.validated.body.status)
  res.json(new ApiResponse({ user }, 'Account status updated'))
}
