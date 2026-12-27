import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { describe, expect, it } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, testPassword, uniqueEmail } from './helpers/auth.js'
import { User } from '../src/models/User.js'
import { AuditRun } from '../src/models/AuditRun.js'

function childEnvironment(extra = {}) {
  return { ...process.env, NODE_ENV: 'development', MONGODB_URI: testMongoUri,
    FRONTEND_URL: 'http://localhost:5173', LOG_LEVEL: 'info', BCRYPT_ROUNDS: '10',
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
    AUTH_COOKIE_SECURE: 'false', ALLOW_CONSOLE_RESET_LINKS: 'false', ...extra }
}
const cwd = new URL('../', import.meta.url)
describe.skipIf(!testMongoUri)('real backend entry points on an isolated database', () => {
  useTestDatabase()
  it('initializes production indexes additively through the repeatable administrative CLI', async () => {
    const previous = await User.collection.indexes()
    for (let attempt = 0; attempt < 2; attempt++) {
      const child = spawnSync(process.execPath, ['scripts/ensureIndexes.js'], {
        cwd, env: childEnvironment({ NODE_ENV: 'production', FRONTEND_URL: 'https://app.example.com',
          AUTH_COOKIE_SECURE: 'true', DB_ENSURE_INDEXES: 'false' }),
        encoding: 'utf8', timeout: 15000, windowsHide: true,
      })
      expect(child.status).toBe(0)
      expect(child.stdout + child.stderr).toContain('Required database indexes initialized')
      expect(child.stdout + child.stderr).not.toContain(testMongoUri)
    }
    expect(await User.collection.indexes()).toEqual(expect.arrayContaining(previous))
    expect((await User.collection.indexes()).some(index => index.key.email === 1 && index.unique)).toBe(true)
    expect((await AuditRun.collection.indexes()).some(index => index.key.runKey === 1 && index.unique)).toBe(true)
  }, 30000)
  it('creates an administrator through the CLI without leaking credentials', async () => {
    const email = uniqueEmail()
    const child = spawnSync(process.execPath, ['scripts/createAdmin.js'], {
      cwd, env: childEnvironment({ ADMIN_NAME: 'CLI Administrator', ADMIN_EMAIL: email, ADMIN_PASSWORD: testPassword }),
      encoding: 'utf8', timeout: 12000,
    })
    expect(child.status).toBe(0)
    expect((await User.findOne({ email })).role).toBe('ADMIN')
    expect(child.stdout + child.stderr).not.toContain(testPassword)
    expect(child.stdout + child.stderr).not.toContain('passwordHash')
  })
  it('reports a safe conflict and never promotes an existing user through the CLI', async () => {
    const user = await account()
    const child = spawnSync(process.execPath, ['scripts/createAdmin.js'], {
      cwd, env: childEnvironment({ ADMIN_NAME: 'CLI Administrator', ADMIN_EMAIL: user.user.email, ADMIN_PASSWORD: testPassword }),
      encoding: 'utf8', timeout: 12000,
    })
    expect(child.status).toBe(1)
    expect(child.stdout + child.stderr).toContain('EMAIL_ALREADY_REGISTERED')
    expect(child.stdout + child.stderr).not.toContain(testPassword)
    expect((await User.findById(user.user.id)).role).toBe('USER')
  })
  it('verifies startup, session lifecycle, recovery and administration through the live server', async () => {
    const admin = await account({ role: 'ADMIN' })
    const reservation = createServer()
    reservation.listen(0, '127.0.0.1')
    await once(reservation, 'listening')
    const port = reservation.address().port
    await new Promise((resolve) => reservation.close(resolve))
    const child = spawn(process.execPath, ['server.js'], {
      cwd, env: childEnvironment({ PORT: String(port), ALLOW_CONSOLE_RESET_LINKS: 'true' }), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (data) => { output += data })
    child.stderr.on('data', (data) => { output += data })
    try {
      let readiness
      const deadline = Date.now() + 8000
      while (Date.now() < deadline && child.exitCode === null) {
        try {
          readiness = await fetch('http://127.0.0.1:' + port + '/api/v1/ready', { signal: AbortSignal.timeout(500) })
          if (readiness.status === 200) break
        } catch { /* Wait for the real startup sequence. */ }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      expect(readiness?.status).toBe(200)
      expect((await readiness.json()).data.status).toBe('ready')
      const baseUrl = 'http://127.0.0.1:' + port + '/api/v1'
      const health = await fetch(baseUrl + '/health')
      expect(health.status).toBe(200)
      const send = async (path, { body, token, cookie, method = 'POST' } = {}) => {
        const response = await fetch(baseUrl + path, {
          method, signal: AbortSignal.timeout(4000),
          headers: {
            'X-FlowPilot-CSRF': '1',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...(cookie ? { Cookie: cookie } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        })
        return { status: response.status, body: await response.json(),
          cookie: response.headers.get('set-cookie')?.split(';')[0] }
      }
      const credentials = { name: 'Live Test User', email: uniqueEmail(), password: testPassword }
      const registration = await send('/auth/register', { body: credentials })
      expect(registration.status).toBe(201)
      const token = registration.body.data.accessToken
      expect((await send('/auth/me', { method: 'GET', token })).status).toBe(200)
      const rotation = await send('/auth/refresh', { cookie: registration.cookie })
      expect(rotation.status).toBe(200)
      expect(rotation.cookie).not.toBe(registration.cookie)
      const replay = await send('/auth/refresh', { cookie: registration.cookie })
      expect(replay.body.code).toBe('TOKEN_REUSE_DETECTED')
      expect((await send('/auth/me', { method: 'GET', token: rotation.body.data.accessToken })).status).toBe(401)
      const loginBody = { email: credentials.email, password: credentials.password }
      const signedIn = await send('/auth/login', { body: loginBody })
      expect(signedIn.status).toBe(200)
      expect((await send('/auth/logout', { cookie: signedIn.cookie })).status).toBe(200)
      expect((await send('/auth/me', { method: 'GET', token: signedIn.body.data.accessToken })).status).toBe(401)

      const recovery = await send('/auth/forgot-password', { body: { email: credentials.email } })
      expect(recovery.status).toBe(200)
      const resetDeadline = Date.now() + 3000
      while (!output.includes('/reset-password#token=') && Date.now() < resetDeadline) {
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      const resetToken = /\/reset-password#token=([a-f0-9]{64})/.exec(output)?.[1]
      expect(Boolean(resetToken)).toBe(true)
      const reset = await send('/auth/reset-password', { body: { token: resetToken, password: 'new-live-test-password-456' } })
      expect(reset.status).toBe(200)
      expect((await send('/auth/login', { body: loginBody })).status).toBe(401)
      const newLogin = await send('/auth/login', { body: { ...loginBody, password: 'new-live-test-password-456' } })
      expect(newLogin.status).toBe(200)

      const adminLogin = await send('/auth/login', { body: { email: admin.user.email, password: testPassword } })
      expect(adminLogin.status).toBe(200)
      const adminToken = adminLogin.body.data.accessToken
      const listing = await send('/admin/users?role=USER', { method: 'GET', token: adminToken })
      expect(listing.status).toBe(200)
      expect(listing.body.data.users.some((user) => user.id === registration.body.data.user.id)).toBe(true)
      const disabled = await send('/admin/users/' + registration.body.data.user.id + '/status', {
        method: 'PATCH', token: adminToken, body: { status: 'DISABLED' },
      })
      expect(disabled.status).toBe(200)
      expect((await send('/auth/me', { method: 'GET', token: newLogin.body.data.accessToken })).status).toBe(403)
      const structuredOutput = output.split('\n').filter((line) => !line.includes('/reset-password#token=')).join('\n')
      for (const secret of [testPassword, 'new-live-test-password-456', resetToken, token, registration.cookie?.split('=')[1]]) {
        expect(structuredOutput.includes(secret)).toBe(false)
      }
      expect(output).not.toContain('JWT_ACCESS_SECRET')
    } finally {
      if (child.exitCode === null) {
        const exited = once(child, 'exit')
        child.kill('SIGTERM')
        await exited
      }
    }
  }, 30000)
})
