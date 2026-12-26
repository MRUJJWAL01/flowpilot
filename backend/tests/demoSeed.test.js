import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { useTestDatabase, testMongoUri } from './helpers/database.js'
import { User } from '../src/models/User.js'
import { uniqueEmail } from './helpers/auth.js'

describe.skipIf(!testMongoUri)('demo seed CLI', () => {
  useTestDatabase()
  it('creates dedicated accounts idempotently and never changes an existing password', async () => {
    const email = uniqueEmail()
    const secret = 'test-only-demo-password-123'
    const input = { ...process.env, NODE_ENV: 'development', MONGODB_URI: testMongoUri, LOG_LEVEL: 'silent', BCRYPT_ROUNDS: '10',
      JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
      FRONTEND_URL: 'http://localhost:5173', AUTH_COOKIE_SECURE: 'false', AUTH_COOKIE_SAME_SITE: 'lax',
      DEMO_USER_NAME: 'Dedicated Demo', DEMO_USER_EMAIL: email, DEMO_USER_PASSWORD: secret,
      DEMO_ADMIN_NAME: '', DEMO_ADMIN_EMAIL: '', DEMO_ADMIN_PASSWORD: '' }
    const run = (values) => spawnSync(process.execPath, ['scripts/seedDemo.js'], {
      cwd: new URL('../', import.meta.url), env: values, encoding: 'utf8', timeout: 12000, windowsHide: true })
    const first = run(input)
    expect(first.status).toBe(0)
    const stored = await User.findOne({ email }).select('+passwordHash').lean()
    expect(stored.role).toBe('USER')
    const second = run({ ...input, DEMO_USER_PASSWORD: 'different-test-password-456' })
    expect(second.status).toBe(0)
    expect((await User.findOne({ email }).select('+passwordHash')).passwordHash).toBe(stored.passwordHash)
    expect(await User.countDocuments({ email })).toBe(1)
    expect(first.stdout + first.stderr + second.stdout + second.stderr).not.toContain(secret)
  })
})
