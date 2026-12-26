import bcrypt from 'bcrypt'
import { randomToken } from '../../utils/crypto.js'
import { authConfig } from '../../config/auth.js'
import { ApiError } from '../../utils/ApiError.js'
import { passwordSchema } from '../../validators/auth.validator.js'
import { logs, logFailure } from '../../config/logger.js'

let dummyHashPromise
export async function hashPassword(password) {
  const result = passwordSchema.safeParse(password)
  if (!result.success) throw new ApiError(400, 'Invalid password', 'VALIDATION_ERROR')
  try {
    const hash = await bcrypt.hash(password, authConfig.bcryptRounds)
    logs.info('Password hashing completed')
    return hash
  } catch (error) {
    logFailure('Password hashing failed', error)
    throw error
  }
}
export async function verifyPassword(password, hash) {
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72 ||
      typeof hash !== 'string' || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) return false
  try {
    return await bcrypt.compare(password, hash)
  } catch {
    logs.error('Stored password hash could not be verified')
    return false
  }
}
export async function performDummyVerification(password) {
  dummyHashPromise ??= bcrypt.hash(randomToken(), authConfig.bcryptRounds)
  await verifyPassword(password, await dummyHashPromise)
}
