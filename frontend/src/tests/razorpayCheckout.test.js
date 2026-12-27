import { afterEach, describe, expect, it } from 'vitest'
import { loadRazorpay, openRazorpay } from '../features/billing/razorpayCheckout.js'
afterEach(() => { delete window.Razorpay; document.querySelectorAll('script[src*="checkout.razorpay.com"]').forEach((element) => element.remove()) })
describe('official Razorpay Checkout boundary', () => {
  it('accepts only the first callback result from a checkout instance', async () => {
    let options
    window.Razorpay = class { constructor(value) { options = value } on() {} open() {} }
    const result = openRazorpay({ id: 'local', keyId: 'rzp_test_key', subscriptionId: 'sub_test', plan: 'PRO' }, { name: 'Test', email: 'test@example.test' })
    await Promise.resolve()
    options.handler({ razorpay_payment_id: 'pay_first', razorpay_subscription_id: 'sub_test', razorpay_signature: 'signed' })
    options.handler({ razorpay_payment_id: 'pay_second' })
    options.modal.ondismiss()
    expect((await result).input.razorpay_payment_id).toBe('pay_first')
    expect(options.subscription_id).toBe('sub_test')
    expect(options).not.toHaveProperty('order_id')
  })
  it('loads the fixed official script once and permits retry after loading failure', async () => {
    const first = loadRazorpay(), second = loadRazorpay()
    expect(first).toBe(second)
    const failure = expect(first).rejects.toThrow('Unable to load checkout')
    const script = document.querySelector('script')
    expect(script.src).toBe('https://checkout.razorpay.com/v1/checkout.js')
    script.dispatchEvent(new Event('error'))
    await failure
    const next = loadRazorpay()
    const nextFailure = expect(next).rejects.toThrow('Unable to load checkout')
    document.querySelector('script').dispatchEvent(new Event('error'))
    await nextFailure
    expect(next).not.toBe(first)
  })
})
