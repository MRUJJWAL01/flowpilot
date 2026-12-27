import { logs } from '../../utils/logs.js'
let loading
const source = 'https://checkout.razorpay.com/v1/checkout.js'
export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay)
  if (loading) return loading
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = source
    script.async = true
    const timer = setTimeout(() => fail(), 15000)
    function fail() {
      clearTimeout(timer); script.remove(); loading = null
      logs.error('Razorpay checkout script could not load')
      reject(new Error('Unable to load checkout. Check your connection and retry.'))
    }
    script.onerror = fail
    script.onload = () => {
      clearTimeout(timer)
      if (!window.Razorpay) { fail(); return }
      logs.info('Razorpay checkout script loaded')
      resolve(window.Razorpay)
    }
    document.head.append(script)
  })
  return loading
}
export async function openRazorpay(checkout, user) {
  const Razorpay = await loadRazorpay()
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (result) => { if (!settled) { settled = true; resolve(result) } }
    try {
      const instance = new Razorpay({ key: checkout.keyId, subscription_id: checkout.subscriptionId,
        name: 'FlowPilot', description: checkout.plan === 'PRO' ? 'Pro subscription' : 'Business subscription',
        prefill: { name: user.name, email: user.email },
        handler: (result) => finish({ outcome: 'VERIFY', input: { checkoutId: checkout.id,
          razorpay_payment_id: result.razorpay_payment_id, razorpay_subscription_id: result.razorpay_subscription_id,
          razorpay_signature: result.razorpay_signature } }),
        modal: { ondismiss: () => finish({ outcome: 'DISMISSED' }) },
      })
      instance.on('payment.failed', () => { finish({ outcome: 'FAILED' }); instance.close() })
      instance.open()
      logs.info('Razorpay checkout opened')
    } catch {
      logs.error('Razorpay checkout could not open')
      reject(new Error('Unable to open checkout. Retry the pending checkout.'))
    }
  })
}
