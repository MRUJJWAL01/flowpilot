import { ZodError } from 'zod'
import { ApiError } from '../utils/ApiError.js'
import { logs, logFailure } from '../config/logger.js'

export function normalizeError(error) {
  if (error instanceof ApiError) return error
  if (error instanceof ZodError) return new ApiError(400, 'Request validation failed', 'VALIDATION_ERROR',
    error.issues.map((issue) => ({ field: issue.path.join('.'), code: issue.code, message: 'Invalid value' })))
  if (error?.name === 'ValidationError') return new ApiError(400, 'Request validation failed', 'VALIDATION_ERROR',
    Object.keys(error.errors || {}).map((field) => ({ field, message: 'Invalid value' })))
  if (error?.name === 'CastError') return new ApiError(400, 'Invalid identifier', 'INVALID_ID')
  if (error?.code === 11000) return new ApiError(409, 'A record with these values already exists', 'DUPLICATE_KEY')
  if (error?.type === 'entity.parse.failed') return new ApiError(400, 'Request body contains invalid JSON', 'INVALID_JSON')
  if (error?.type === 'entity.too.large') return new ApiError(413, 'Request body is too large', 'PAYLOAD_TOO_LARGE')
  if (error?.type === 'encoding.unsupported' || error?.type === 'charset.unsupported') {
    return new ApiError(415, 'Unsupported request encoding', 'UNSUPPORTED_ENCODING')
  }
  return new ApiError(500, 'An unexpected error occurred', 'INTERNAL_SERVER_ERROR')
}

export function errorHandler(error, req, res, next) {
  const failure = normalizeError(error)
  const logger = req.log || logs
  if (failure.statusCode >= 500) logFailure('Request failed', error, logger)
  else logger.info({ code: failure.code, statusCode: failure.statusCode }, 'Request rejected')
  if (res.headersSent) return next(error)
  res.status(failure.statusCode).json({
    success: false, message: failure.message, code: failure.code,
    errors: failure.errors, requestId: req.id,
  })
}
