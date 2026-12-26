import { User } from '../models/User.js'
import { RefreshSession } from '../models/RefreshSession.js'
import { logs, logFailure } from './logger.js'

export async function ensureAuthIndexes() {
  try {
    await Promise.all([User.createIndexes(), RefreshSession.createIndexes()])
    logs.info('Authentication indexes verified')
  } catch (error) {
    logFailure('Authentication index initialization failed', error)
    throw error
  }
}
