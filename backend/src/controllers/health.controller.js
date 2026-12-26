import { isDatabaseReady } from '../config/database.js'
import { ApiResponse } from '../utils/ApiResponse.js'
import { ApiError } from '../utils/ApiError.js'

export function health(req, res) {
  res.status(200).json(new ApiResponse({ service: 'flowpilot-api', version: 'v1', status: 'healthy' }, 'FlowPilot API is healthy'))
}

export function ready(req, res, next) {
  if (!isDatabaseReady()) return next(new ApiError(503, 'FlowPilot API is not ready', 'DATABASE_UNAVAILABLE'))
  res.status(200).json(new ApiResponse({ service: 'flowpilot-api', version: 'v1', status: 'ready' }, 'FlowPilot API is ready'))
}
