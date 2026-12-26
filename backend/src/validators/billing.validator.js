import { z } from 'zod'
import { ApiError } from '../utils/ApiError.js'

export const emptyBillingInput = z.strictObject({})
export const checkoutSchema = z.strictObject({ plan: z.enum(['PRO', 'BUSINESS']) })
export const completeCheckoutSchema = z.strictObject({ outcome: z.enum(['SUCCEEDED', 'FAILED', 'CANCELLED']) })
export const checkoutParamsSchema = z.strictObject({ checkoutId: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid checkout') })
const keySchema = z.string().min(1).max(128).regex(/^[\x21-\x7E]+$/)
export function requireBillingKey(req, res, next) {
  const result = keySchema.safeParse(req.get('Idempotency-Key'))
  if (!result.success) return next(new ApiError(400, 'Send a valid Idempotency-Key header', 'INVALID_IDEMPOTENCY_KEY',
    [{ field: 'headers.Idempotency-Key', code: 'invalid_key', message: 'Use 1–128 printable characters without spaces' }]))
  req.billingKey = result.data
  next()
}
