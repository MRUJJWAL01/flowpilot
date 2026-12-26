import { ApiResponse } from '../utils/ApiResponse.js'
import { userDashboard, adminDashboard } from '../services/dashboard/summary.service.js'

export async function summary(req, res) {
  res.json(new ApiResponse({ summary: await userDashboard(req.auth.userId) }, 'Dashboard retrieved'))
}
export async function administrative(req, res) {
  res.json(new ApiResponse({ summary: await adminDashboard() }, 'Admin dashboard retrieved'))
}
