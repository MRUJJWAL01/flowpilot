import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { authConfig } from '../config/auth.js'

export const randomToken = () => randomBytes(32).toString('hex')
export const tokenId = () => randomUUID()
export const hashToken = (value) => createHash('sha256').update(value).digest('hex')
export const privateDigest = (value) => createHmac('sha256', authConfig.refreshSecret)
  .update('flowpilot:account-rate-limit:').update(value).digest('hex')
export function equalHashes(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) return false
  return timingSafeEqual(Buffer.from(left), Buffer.from(right))
}
