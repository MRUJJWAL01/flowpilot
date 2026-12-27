import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { BrowserClient, waitUntil } from './qa/browserClient.js'
import { verifyBilling } from './qa/billingChecks.js'
import { verifyAdmin } from './qa/adminChecks.js'
import { verifyWebsites } from './qa/websiteChecks.js'

const logs = {
  info: (message, details = {}) => console.info(JSON.stringify({ message, ...details })),
  error: (message, details = {}) => console.error(JSON.stringify({ message, ...details })),
}
const root = fileURLToPath(new URL('../../', import.meta.url))
const artifacts = await mkdtemp(join(tmpdir(), 'flowpilot-frontend-qa-'))
const children = []
const clients = []
const checks = []
let websiteResults
let mongo
let backendOutput = ''
let browserErrors = 0
let activeRefreshes = 0
let peakRefreshes = 0
let refreshRequests = 0
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
function check(condition, name) {
  if (!condition) throw new Error('Failed: ' + name)
  checks.push(name)
  logs.info('Browser check passed', { check: name })
}
async function port() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const selected = server.address().port
  await new Promise((done) => server.close(done))
  return selected
}
function start(command, args, options = {}) {
  const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...options })
  children.push(child)
  child.on('exit', (code, signal) => logs.info('Verification process stopped', { program: args[0], code, signal }))
  child.on('error', () => logs.error('Verification child process failed to start'))
  return child
}
async function waitHttp(url) {
  logs.info('Waiting for local service', { path: new URL(url).pathname })
  await waitUntil(async () => (await fetch(url, { signal: AbortSignal.timeout(1000) })).status === 200, 'HTTP readiness ' + new URL(url).pathname, 20000)
}
function observe(client) {
  const active = new Set()
  client.on('Runtime.exceptionThrown', () => { browserErrors++ })
  client.on('Network.requestWillBeSent', (event) => {
    if (new URL(event.request.url).pathname.endsWith('/api/v1/auth/refresh')) {
      active.add(event.requestId)
      activeRefreshes++
      refreshRequests++
      peakRefreshes = Math.max(peakRefreshes, activeRefreshes)
    }
  })
  const ended = ({ requestId }) => { if (active.delete(requestId)) activeRefreshes-- }
  client.on('Network.loadingFinished', ended)
  client.on('Network.loadingFailed', ended)
}
try {
  const backendPort = await port()
  const frontendPort = await port()
  const debugPort = await port()
  const origin = 'http://127.0.0.1:' + frontendPort
  const databaseName = 'flowpilot_test_browser_' + randomUUID().replaceAll('-', '')
  mongo = await MongoMemoryReplSet.create({ binary: { version: '7.0.14' }, replSet: { count: 1, storageEngine: 'wiredTiger' } })
  const childEnv = { ...process.env, NODE_ENV: 'development', PORT: String(backendPort),
    MONGODB_URI: mongo.getUri(databaseName), FRONTEND_URL: origin,
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
    BCRYPT_ROUNDS: '10', AUTH_COOKIE_SECURE: 'false', AUTH_COOKIE_SAME_SITE: 'lax',
    ALLOW_CONSOLE_RESET_LINKS: 'true', LOG_LEVEL: 'info', BILLING_PROVIDER: 'mock',
    MOCK_PRO_PRICE_PAISA: '100000', MOCK_BUSINESS_PRICE_PAISA: '250000',
    API_RATE_LIMIT_MAX: '10000', AUTH_REGISTER_MAX: '10000', AUTH_LOGIN_MAX: '10000',
    AUTH_FORGOT_MAX: '10000', AUTH_RESET_MAX: '10000', AUTH_REFRESH_MAX: '10000', AUTH_CHANGE_MAX: '10000',
    AUTH_ACCOUNT_COOLDOWN_MS: '1000', AUDIT_INTEGRATION_MODULE: '', SCHEDULER_ENABLED: 'true', PAGESPEED_ENABLED: 'true' }
  const backend = start(process.execPath, ['server.js'], { cwd: join(root, 'backend'), env: childEnv })
  backend.stdout.on('data', (data) => { backendOutput += data })
  backend.stderr.on('data', (data) => { backendOutput += data })
  await waitHttp('http://127.0.0.1:' + backendPort + '/api/v1/ready')
  const frontend = start(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(frontendPort), '--bypass-lock'], {
    cwd: join(root, 'frontend'), env: { ...process.env, VITE_API_BASE_URL: '/api/v1', DEV_API_PROXY_TARGET: 'http://127.0.0.1:' + backendPort },
  })
  frontend.stdout.resume()
  frontend.stderr.resume()
  await waitHttp(origin)
  const chrome = start(chromePath, ['--headless=new', '--remote-debugging-port=' + debugPort,
    '--user-data-dir=' + join(artifacts, 'chrome-profile'), '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-default-apps', 'about:blank'])
  chrome.stdout.resume()
  chrome.stderr.resume()
  const debug = 'http://127.0.0.1:' + debugPort
  await waitHttp(debug + '/json/version')
  async function tab(path) {
    const target = await (await fetch(debug + '/json/new?about:blank', { method: 'PUT' })).json()
    const client = await BrowserClient.open(target)
    clients.push(client)
    observe(client)
    await client.navigate(origin + path)
    return client
  }
  const page = await tab('/login')
  await page.heading('Sign in')
  check(true, 'Sign-in page restores to a verified signed-out state')
  async function layouts(client, name) {
    for (const width of [320, 375, 768, 1024, 1440]) {
      await client.viewport(width)
      check(await client.evaluate('document.documentElement.scrollWidth <= innerWidth'), name + ' has no horizontal overflow at ' + width + 'px')
    }
  }
  async function screenshot(client, name) {
    const capture = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(join(artifacts, name + '.png'), Buffer.from(capture.data, 'base64'))
  }
  if (process.argv.includes('--websites-only')) {
    websiteResults = await verifyWebsites({ page, origin, check, layouts, screenshot })
    check(browserErrors === 0, 'No uncaught browser exceptions during website audits')
  } else if (process.argv.includes('--admin-only')) {
    await verifyAdmin({ page, origin, check, layouts, screenshot, createAdmin: async (email, password) => {
      const child = start(process.execPath, ['scripts/createAdmin.js'], { cwd: join(root, 'backend'),
        env: { ...childEnv, ADMIN_NAME: 'Verification Admin', ADMIN_EMAIL: email, ADMIN_PASSWORD: password } })
      child.stdout.resume(); child.stderr.resume()
      const [code] = await once(child, 'exit')
      if (code !== 0) throw new Error('Isolated administrator initialization failed')
    } })
    check(browserErrors === 0, 'No uncaught browser exceptions during administration')
  } else if (process.argv.includes('--billing-only')) {
    await verifyBilling({ page, origin, check, layouts, screenshot })
    check(browserErrors === 0, 'No uncaught browser exceptions during billing')
  } else {
  await layouts(page, 'Sign in')
  await screenshot(page, 'login-desktop')
  await page.viewport(375)
  await screenshot(page, 'login-mobile')
  await page.click('button', 'Sign in')
  await waitUntil(() => page.evaluate('document.querySelector("#login-email")?.getAttribute("aria-invalid") === "true"'), 'required login validation')
  check((await page.text()).includes('Enter your password.'), 'Required login fields validate before submission')
  await page.click('a', 'Create an account')
  await page.heading('Create your account')
  await layouts(page, 'Registration')
  const email = 'qa' + randomUUID().replaceAll('-', '') + 'x'.repeat(30) + '@' + 'a'.repeat(63) + '.' + 'b'.repeat(63) + '.test'
  const password = randomBytes(16).toString('hex')
  await page.fill('#register-name', 'Browser Test User')
  await page.fill('#register-email', email)
  await page.fill('#register-password', password)
  await page.fill('#register-confirm', password)
  await page.click('button', 'Create account')
  await page.heading('Dashboard')
  await page.click('button[aria-label="Account menu"]')
  check((await page.text()).includes(email), 'Registration opens the authenticated dashboard using the actual account')
  await page.key('Escape', 27)
  await page.click('a', 'Settings')
  await page.heading('Settings')
  const updatedName = ('Browser Updated ' + 'Name '.repeat(18)).slice(0, 100).trim()
  await page.fill('#profile-name', updatedName)
  await page.click('button', 'Save changes')
  await waitUntil(() => page.evaluate('[...document.querySelectorAll("button")].some((button) => button.textContent.trim() === "Save changes" && button.disabled)'), 'saved profile state')
  await page.click('button[aria-label="Account menu"]')
  check((await page.text()).includes(updatedName), 'Profile update appears immediately in the account menu')
  await page.key('Escape', 27)
  await page.reload()
  await page.heading('Settings')
  await waitUntil(() => page.evaluate('document.querySelector("#profile-name")?.value === ' + JSON.stringify(updatedName)), 'restored profile')
  check(true, 'Reload restores the authenticated session and current profile')
  await layouts(page, 'Settings with long account values')
  await screenshot(page, 'settings-desktop')
  await page.viewport(375)
  await screenshot(page, 'settings-mobile')
  await page.click('button[aria-label="Open navigation"]')
  await waitUntil(() => page.evaluate('!!document.querySelector("dialog[open]")'), 'mobile navigation')
  check(await page.evaluate('document.body.style.overflow === "hidden"'), 'Mobile navigation locks background scrolling')
  await page.key('Escape', 27)
  check(await page.evaluate('!document.querySelector("dialog[open]") && document.activeElement?.getAttribute("aria-label") === "Open navigation"'), 'Mobile navigation closes on Escape and restores focus')
  await page.click('button[aria-label="Open navigation"]')
  await page.click('dialog a', 'Dashboard')
  await page.heading('Dashboard')
  check(await page.evaluate('!document.querySelector("dialog[open]")'), 'Mobile navigation closes after choosing a route')
  await layouts(page, 'Dashboard')
  await screenshot(page, 'dashboard-desktop')

  const second = await tab('/dashboard')
  await second.heading('Dashboard')
  await waitUntil(() => activeRefreshes === 0, 'refresh completion')
  peakRefreshes = 0
  refreshRequests = 0
  await Promise.all([page.reload(), second.reload()])
  await Promise.all([page.heading('Dashboard'), second.heading('Dashboard')])
  check(refreshRequests === 2 && peakRefreshes === 1, 'Two tabs reload with one serialized refresh per tab and no overlapping refresh requests')
  check(await page.evaluate('localStorage.length === 0 && sessionStorage.length === 0') &&
    await second.evaluate('localStorage.length === 0 && sessionStorage.length === 0'), 'Access credentials are absent from persistent browser storage in both tabs')
  await page.viewport(1440)
  await page.click('a', 'Settings')
  await page.heading('Settings')
  await page.fill('#profile-name', 'Cross Tab Verified')
  await page.click('button', 'Save changes')
  await second.click('button[aria-label="Account menu"]')
  await waitUntil(async () => (await second.text()).includes('Cross Tab Verified'), 'cross-tab profile update')
  await second.key('Escape', 27)
  check(true, 'Profile changes propagate to another authenticated tab without sharing credentials')
  await page.click('button[aria-label="Account menu"]')
  await page.click('[role="menuitem"]', 'Sign out')
  await Promise.all([page.heading('Sign in'), second.heading('Sign in')])
  check(true, 'Current-session logout clears protected content across tabs')

  await page.fill('#login-email', email)
  await page.fill('#login-password', 'wrong-' + randomBytes(8).toString('hex'))
  await page.click('button', 'Sign in')
  await waitUntil(async () => (await page.text()).includes('Incorrect email or password.'), 'invalid login response')
  check(await page.evaluate('document.querySelector("#login-email").value === ' + JSON.stringify(email)), 'Invalid credentials show a concise error and preserve email')
  await page.click('a', 'Forgot password?')
  await page.heading('Reset your password')
  await layouts(page, 'Forgot password')
  await page.fill('#forgot-email', email)
  await page.click('button', 'Send reset link')
  await waitUntil(async () => (await page.text()).includes('If an account exists for this email'), 'generic password recovery response')
  check(true, 'Forgot password uses the generic real backend response')
  await waitUntil(() => /reset-password#token=([a-f0-9]{64})/.test(backendOutput), 'development recovery link')
  const resetToken = /reset-password#token=([a-f0-9]{64})/.exec(backendOutput)[1]
  const resetUrl = origin + '/reset-password#token=' + resetToken
  await page.navigate(resetUrl)
  await page.heading('Set a new password')
  await waitUntil(() => page.evaluate('!!document.querySelector("#reset-password")'), 'reset form')
  check(await page.evaluate('location.hash === ""'), 'Recovery token is captured in memory and removed from browser history')
  await layouts(page, 'Reset password')
  await page.reload()
  await page.heading('Set a new password')
  await waitUntil(async () => (await page.text()).includes('Request a new reset link'), 'reloaded reset link state')
  check(true, 'Reload after removing the recovery token offers a new-link action')
  await page.navigate(resetUrl)
  await page.heading('Set a new password')
  await waitUntil(() => page.evaluate('!!document.querySelector("#reset-password")'), 'valid reset form')
  const resetPassword = randomBytes(16).toString('hex')
  await page.fill('#reset-password', resetPassword)
  await page.fill('#reset-confirm', resetPassword)
  await page.click('button', 'Reset password')
  await page.heading('Sign in')
  check((await page.text()).includes('Password updated.'), 'Legitimate password reset requires a fresh sign-in')
  await page.fill('#login-email', email)
  await page.fill('#login-password', resetPassword)
  await page.click('button', 'Sign in')
  await Promise.all([page.heading('Dashboard'), second.heading('Dashboard')])
  check(true, 'Sign-in after reset coordinates the new account session across tabs')
  await page.click('a', 'Settings')
  await page.heading('Settings')
  const changedPassword = randomBytes(16).toString('hex')
  await page.fill('#change-current', resetPassword)
  await page.fill('#change-new', changedPassword)
  await page.fill('#change-confirm', changedPassword)
  await page.click('button', 'Update password')
  await Promise.all([page.heading('Sign in'), second.heading('Sign in')])
  check((await page.text()).includes('Password updated.'), 'Password change invalidates sessions and redirects all tabs to sign in')
  await page.fill('#login-email', email)
  await page.fill('#login-password', changedPassword)
  await page.click('button', 'Sign in')
  await Promise.all([page.heading('Dashboard'), second.heading('Dashboard')])
  await page.click('a', 'Settings')
  await page.heading('Settings')
  await page.viewport(320)
  await page.click('button', 'Sign out of all sessions')
  await waitUntil(() => page.evaluate('!!document.querySelector("dialog[open]")'), 'logout-all confirmation')
  check(await page.evaluate('document.activeElement?.textContent.trim() === "Cancel"'), 'Confirmation initially focuses the cancellation action')
  await page.key('Tab', 9)
  await page.key('Tab', 9)
  check(await page.evaluate('document.querySelector("dialog[open]")?.contains(document.activeElement)'), 'Native confirmation keeps keyboard focus inside the dialog')
  check(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Confirmation fits a 320px viewport')
  await page.key('Escape', 27)
  check(await page.evaluate('!document.querySelector("dialog[open]")'), 'Confirmation supports Escape cancellation')
  await page.click('button', 'Sign out of all sessions')
  await page.click('button', 'Sign out everywhere')
  await Promise.all([page.heading('Sign in'), second.heading('Sign in')])
  await waitUntil(async () => (await page.text()).includes('Signed out of all sessions.'), 'server logout-all confirmation')
  check((await page.text()).includes('Signed out of all sessions.'), 'Confirmed logout-all reaches the real backend and signs out both tabs')
  await page.navigate(origin + '/settings')
  await page.heading('Sign in')
  check(await page.evaluate('location.pathname === "/login"'), 'Signed-out access to settings redirects to sign in')
  await page.navigate(origin + '/not-a-page')
  await page.heading('Page not found')
  await layouts(page, 'Not found')
  await page.navigate(origin + '/403')
  await page.heading('Access denied')
  await layouts(page, 'Forbidden')
  check(browserErrors === 0, 'No uncaught browser exceptions')
  const structured = backendOutput.split('\n').filter((line) => !line.includes('/reset-password#token=')).join('\n')
  check(![password, resetPassword, changedPassword, resetToken].some((secret) => structured.includes(secret)), 'Application logs omit passwords and reset credentials')
  }
  const result = { date: new Date().toISOString(), passed: checks.length, failed: 0,
    checks, websiteResults, viewports: [320, 375, 768, 1024, 1440], screenshots: artifacts,
    database: 'isolated temporary MongoDB 7.0.14 replica set', browser: 'Chrome headless' }
  await writeFile(join(artifacts, 'result.json'), JSON.stringify(result, null, 2))
  logs.info('Frontend browser verification passed', { passed: checks.length, artifacts })
} catch (error) {
  logs.error('Frontend browser verification failed', { check: error.message, artifacts })
  const active = clients[0]
  if (active) {
    try {
      const capture = await active.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
      await writeFile(join(artifacts, 'failure.png'), Buffer.from(capture.data, 'base64'))
      const controls = await active.evaluate(`(() => {
        const button = document.querySelector('button[aria-label="Account menu"]')
        const box = button?.getBoundingClientRect()
        const target = box && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        return { overflowElements: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(-12).map(el => ({tag:el.tagName, className:el.getAttribute('class'), right:el.getBoundingClientRect().right})), viewport: innerWidth, width:document.documentElement.scrollWidth, dialogs: document.querySelectorAll('dialog[open]').length,
          expanded: button?.getAttribute('aria-expanded'), scrollY, active: document.activeElement?.tagName,
          target: target?.tagName, targetLabel: target?.getAttribute('aria-label'),
          targetClass: target?.getAttribute('class'), overflow: document.body.style.overflow }
      })()`)
      logs.info('Browser failure context', controls)
    } catch { logs.error('Browser failure capture unavailable') }
  }
  await writeFile(join(artifacts, 'result.json'), JSON.stringify({ failed: 1, passed: checks.length, checks, failure: error.message }, null, 2))
  process.exitCode = 1
} finally {
  clients.forEach((client) => client.close())
  for (const child of children.reverse()) {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill('SIGTERM')
      await exited
    }
  }
  await mongo?.stop()
  const profile = resolve(artifacts, 'chrome-profile')
  if (profile.startsWith(resolve(artifacts) + sep)) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
