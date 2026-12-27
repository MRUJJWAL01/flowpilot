import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { csrfProtection, noStore } from '../middleware/csrf.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { plans, subscription, checkout, complete, cancel, verify, reconcile, history, pendingCheckout } from '../controllers/billing.controller.js'
import { emptyBillingInput, checkoutSchema, completeCheckoutSchema,
  checkoutParamsSchema, requireBillingKey, verifyCheckoutSchema, billingHistoryQuery } from '../validators/billing.validator.js'

const router = Router()
router.use(noStore, authenticate)
const read = validate({ query: emptyBillingInput, params: emptyBillingInput })
router.get('/plans', read, plans)
router.get('/subscription', read, subscription)
router.get('/history', validate({ query: billingHistoryQuery, params: emptyBillingInput }), history)
router.get('/checkout/:checkoutId', validate({ query: emptyBillingInput, params: checkoutParamsSchema }), pendingCheckout)
router.use(csrfProtection({ requiresBody: true }), requireBillingKey)
router.post('/checkout', validate({ body: checkoutSchema, query: emptyBillingInput, params: emptyBillingInput }), checkout)
router.post('/checkout/:checkoutId/complete',
  validate({ body: completeCheckoutSchema, query: emptyBillingInput, params: checkoutParamsSchema }), complete)
router.post('/verify', validate({ body: verifyCheckoutSchema, query: emptyBillingInput, params: emptyBillingInput }), verify)
router.post('/reconcile', validate({ body: emptyBillingInput, query: emptyBillingInput, params: emptyBillingInput }), reconcile)
router.post('/change-plan', validate({ body: checkoutSchema, query: emptyBillingInput, params: emptyBillingInput }), checkout)
router.post('/cancel', validate({ body: emptyBillingInput, query: emptyBillingInput, params: emptyBillingInput }), cancel)
export default router
