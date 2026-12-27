import { validateProviderPlan, razorpayClient } from '../src/providers/payment/razorpay.provider.js'
import { env } from '../src/config/env.js'
import { logs, logFailure } from '../src/config/logger.js'
try {
  const client = razorpayClient()
  for (const code of ['PRO', 'BUSINESS']) {
    if (!/^plan_[A-Za-z0-9]+$/.test(env.razorpay.plans[code] || '')) throw new Error('Configure both Razorpay test plan IDs first')
    const plan = await validateProviderPlan(client, code)
    logs.info({ plan: code, providerPlanId: plan.id, amountPaisa: plan.item.amount, currency: plan.item.currency }, 'Razorpay test plan validated')
  }
  logs.info('Razorpay plan validation completed; no provider resources were created')
} catch (error) {
  logFailure('Razorpay plan validation failed; check test credentials, plan IDs and prices', error)
  process.exitCode = 1
}
