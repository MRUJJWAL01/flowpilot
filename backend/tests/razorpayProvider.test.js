import { createServer } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { env } from '../src/config/env.js'
import { razorpayClient, providerCall, validateProviderPlan } from '../src/providers/payment/razorpay.provider.js'
let server, base, status = 200, requests = []
const original = { ...env.razorpay }
beforeAll(async () => {
  Object.assign(env.razorpay, { keyId: 'rzp_test_transport', keySecret: 'test-only-transport-secret', plans: { PRO: 'plan_Pro', BUSINESS: 'plan_Business' } })
  server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    requests.push({ path: req.url, method: req.method, body: body ? JSON.parse(body) : null, authenticated: req.headers.authorization?.startsWith('Basic ') })
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(status === 200 ? req.url.includes('/plans/') ? { id: 'plan_Pro', period: 'monthly', interval: 1,
      item: { amount: env.billing.proAmountPaisa, currency: 'INR' } } : { id: 'sub_Test', status: 'created' } : { error: { description: 'private provider error' } }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = 'http://127.0.0.1:' + server.address().port
})
afterAll(async () => { Object.assign(env.razorpay, original); await new Promise((resolve) => server.close(resolve)) })
function client() {
  const value = razorpayClient()
  expect(value.api.rq.defaults.baseURL).toBe('https://api.razorpay.com')
  expect(value.api.rq.defaults.timeout).toBe(10000)
  expect(value.api.rq.defaults.maxRedirects).toBe(0)
  value.api.rq.defaults.baseURL = base
  value.api.rq.defaults.proxy = false
  return value
}
describe('installed official Razorpay SDK against controlled HTTP', () => {
  it('uses subscription APIs and serializes server-owned plans and command notes', async () => {
    status = 200; requests = []
    const sdk = client()
    await validateProviderPlan(sdk, 'PRO')
    await providerCall(() => sdk.subscriptions.create({ plan_id: 'plan_Pro', total_count: 12, quantity: 1, customer_notify: 1, notes: { flowpilot_command: 'local-command' } }))
    expect(requests.map((item) => item.path)).toEqual(['/v1/plans/plan_Pro', '/v1/subscriptions'])
    expect(requests.every((item) => item.authenticated)).toBe(true)
    expect(requests[1].body).toMatchObject({ plan_id: 'plan_Pro', total_count: 12, notes: { flowpilot_command: 'local-command' } })
    expect(requests[1].body).not.toHaveProperty('order_id')
  })
  it.each([[401, 'RAZORPAY_AUTH_FAILED'], [503, 'RAZORPAY_UNCERTAIN']])('sanitizes HTTP %s and does not change the selected provider', async (code, expected) => {
    status = code
    await expect(providerCall(() => client().subscriptions.fetch('sub_Test'))).rejects.toMatchObject({ code: expected, statusCode: 503 })
  })
})
