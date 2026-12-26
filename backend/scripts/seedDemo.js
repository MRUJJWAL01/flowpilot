import { registerSchema } from '../src/validators/auth.validator.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { User } from '../src/models/User.js'
import { hashPassword } from '../src/services/auth/password.service.js'
import { logs, logFailure } from '../src/config/logger.js'

class SeedInputError extends Error {}

function credentials(prefix, role) {
  const value = registerSchema.safeParse({ name: process.env[prefix + '_NAME'],
    email: process.env[prefix + '_EMAIL'], password: process.env[prefix + '_PASSWORD'] })
  if (!value.success) throw new SeedInputError('Provide valid ' + prefix + '_NAME, _EMAIL and _PASSWORD variables')
  return { ...value.data, role }
}
try {
  const accounts = [credentials('DEMO_USER', 'USER')]
  if (['NAME', 'EMAIL', 'PASSWORD'].some((suffix) => process.env['DEMO_ADMIN_' + suffix])) accounts.push(credentials('DEMO_ADMIN', 'ADMIN'))
  if (new Set(accounts.map((value) => value.email)).size !== accounts.length) throw new SeedInputError('Demo accounts must use distinct email addresses')
  await connectDatabase()
  await User.createIndexes()
  for (const account of accounts) {
    const existing = await User.findOne({ email: account.email }).select('_id role').lean()
    if (existing) {
      if (existing.role !== account.role) throw new Error('An existing account has a different role; no account was modified')
      logs.info({ role: existing.role }, 'Existing demo account preserved; password and status unchanged')
      continue
    }
    try {
      await User.create({ name: account.name, email: account.email, role: account.role,
        status: 'ACTIVE', passwordHash: await hashPassword(account.password) })
      logs.info({ role: account.role }, 'Demo account created')
    } catch (error) {
      if (error.code !== 11000) throw error
      const concurrent = await User.findOne({ email: account.email }).select('role').lean()
      if (concurrent?.role !== account.role) throw new Error('Demo account role conflict', { cause: error })
      logs.info('Concurrent demo account creation preserved')
    }
  }
} catch (error) {
  if (error instanceof SeedInputError) logs.error(error.message)
  else logFailure('Demo seed failed; check credentials, database and account roles', error)
  process.exitCode = 1
} finally {
  try { await disconnectDatabase() } catch (error) { logFailure('Demo seed database disconnect failed', error); process.exitCode = 1 }
}
