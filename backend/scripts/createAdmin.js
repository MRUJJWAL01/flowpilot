import { ApiError } from '../src/utils/ApiError.js'
import { env } from '../src/config/env.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { User } from '../src/models/User.js'
import { createAdministrator } from '../src/services/admin/admin.service.js'
import { logs, logFailure } from '../src/config/logger.js'

try {
  await connectDatabase()
  await User.createIndexes()
  await createAdministrator({ name: env.admin.name, email: env.admin.email, password: env.admin.password })
  logs.info('Administrator initialization completed')
} catch (error) {
  if (error instanceof ApiError) logs.error({ code: error.code }, error.message)
  else logFailure('Administrator initialization failed; verify configuration and account uniqueness', error)
  process.exitCode = 1
} finally {
  try { await disconnectDatabase() } catch (error) {
    logFailure('Administrator initialization could not close the database connection', error)
    process.exitCode = 1
  }
}
