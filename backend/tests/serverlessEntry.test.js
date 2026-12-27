import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { describe, expect, it } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, testPassword } from './helpers/auth.js'

const frontendOrigin = 'https://app.example.com'
describe.skipIf(!testMongoUri)('direct Express export with real isolated MongoDB', () => {
  useTestDatabase()
  it('initializes a cold exported app and authenticates both roles without server.js or cron', async () => {
    const user = await account()
    const admin = await account({ role: 'ADMIN' })
    const reservation = createServer()
    reservation.listen(0, '127.0.0.1')
    await once(reservation, 'listening')
    const port = reservation.address().port
    await new Promise(resolve => reservation.close(resolve))
    const source = "import {createServer} from 'node:http'; import app from './src/app.js'; if(app.get('trust proxy')!==1)throw new Error('Production proxy setting was not applied'); const server=createServer(app); server.listen(Number(process.env.PORT),'127.0.0.1');"
    const child = spawn(process.execPath, ['--input-type=module', '-e', source], {
      cwd: new URL('../', import.meta.url), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NODE_ENV: 'production', VERCEL: '1', PORT: String(port), MONGODB_URI: testMongoUri,
        FRONTEND_URL: frontendOrigin, CORS_ORIGINS: '', TRUST_PROXY: 'false', DB_ENSURE_INDEXES: 'false', AUTH_COOKIE_SECURE: 'true', AUTH_COOKIE_SAME_SITE: 'none',
        ALLOW_CONSOLE_RESET_LINKS: 'false', BCRYPT_ROUNDS: '10', LOG_LEVEL: 'info', BILLING_PROVIDER: 'mock',
        JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex') },
    })
    let output = ''
    child.stdout.on('data', data => { output += data })
    child.stderr.on('data', data => { output += data })
    const base = 'http://127.0.0.1:' + port + '/api/v1'
    try {
      let health
      const deadline = Date.now() + 8000
      while (Date.now() < deadline && child.exitCode === null) {
        try { health = await fetch(base + '/health', { signal: AbortSignal.timeout(500) }); if (health.status === 200) break } catch { /* Wait for the test HTTP listener. */ }
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      expect(health?.status).toBe(200)
      expect(output).not.toContain('Connecting to MongoDB')
      for (const [fixture, role] of [[user, 'USER'], [admin, 'ADMIN']]) {
        const login = await fetch(base + '/auth/login', { method: 'POST', signal: AbortSignal.timeout(15000),
          headers: { 'Content-Type': 'application/json', 'X-FlowPilot-CSRF': '1', Origin: frontendOrigin,
            'X-Forwarded-For': '203.0.113.10', Forwarded: 'for=203.0.113.10;proto=https' },
          body: JSON.stringify({ email: fixture.user.email, password: testPassword }) })
        expect(login.status).toBe(200)
        const session = (await login.json()).data
        expect(session.user.role).toBe(role)
        const profile = await fetch(base + '/auth/me', { headers: { Authorization: 'Bearer ' + session.accessToken } })
        expect(profile.status).toBe(200)
        expect((await profile.json()).data.user.role).toBe(role)
        const logout = await fetch(base + '/auth/logout', { method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-FlowPilot-CSRF': '1', Origin: frontendOrigin,
            Cookie: login.headers.get('set-cookie').split(';')[0] }, body: '{}' })
        expect(logout.status).toBe(200)
        expect(output).not.toContain(session.accessToken)
      }
      const ready = await fetch(base + '/ready')
      expect(ready.status).toBe(200)
      expect((await ready.json()).data.status).toBe('ready')
      expect(output.match(/Database initialized for API requests/g)).toHaveLength(1)
      expect(output).not.toContain('Audit scheduler and worker started')
      expect(output).not.toContain(testPassword)
      expect(output).not.toContain('ERR_ERL_')
      expect(output).toContain('HTTP proxy trust configured')
      expect(output).toContain('"trustProxy":1')
      expect(output).toContain('"ensureIndexes":false')
      expect(output).not.toContain('indexes verified')
    } finally {
      if (child.exitCode === null) { const exited = once(child, 'exit'); child.kill('SIGTERM'); await exited }
    }
  }, 30000)
})
