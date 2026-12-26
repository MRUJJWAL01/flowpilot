import mongoose from 'mongoose'
import { ApiError } from '../../utils/ApiError.js'
import { logs } from '../../config/logger.js'

export async function assertAuditWebsiteOwner(userId, websiteId) {
  const Website = mongoose.models.Website
  if (!Website) {
    logs.error('Audit website integration is unavailable')
    throw new ApiError(503, 'Website management is not available', 'WEBSITE_MODULE_UNAVAILABLE')
  }
  const website = await Website.findOne({ _id: websiteId, userId }).select('_id userId').lean()
  if (!website) throw new ApiError(404, 'Website not found', 'WEBSITE_NOT_FOUND')
  return website
}
