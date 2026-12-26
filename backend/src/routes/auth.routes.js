import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { csrfProtection, noStore } from '../middleware/csrf.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { registerLimiter, loginLimiter, loginAccountLimiter, refreshLimiter, forgotLimiter,
  forgotAccountLimiter, resetLimiter, changePasswordLimiter } from '../middleware/authRateLimit.middleware.js'
import { registerSchema, loginSchema, emptyBodySchema, forgotPasswordSchema,
  resetPasswordSchema, changePasswordSchema } from '../validators/auth.validator.js'
import * as auth from '../controllers/auth.controller.js'
import { me } from '../controllers/user.controller.js'

const router = Router()
router.use(noStore)
router.post('/register', csrfProtection({ requiresBody: true }), validate({ body: registerSchema }), registerLimiter, auth.register)
router.post('/login', csrfProtection({ requiresBody: true }), validate({ body: loginSchema }), loginLimiter, loginAccountLimiter, auth.login)
router.post('/refresh', csrfProtection(), validate({ body: emptyBodySchema }), refreshLimiter, auth.refresh)
router.post('/logout', csrfProtection(), validate({ body: emptyBodySchema }), auth.logout)
router.post('/forgot-password', csrfProtection({ requiresBody: true }), validate({ body: forgotPasswordSchema }),
  forgotLimiter, forgotAccountLimiter, auth.forgotPassword)
router.post('/reset-password', csrfProtection({ requiresBody: true }), validate({ body: resetPasswordSchema }), resetLimiter, auth.resetPassword)
router.get('/me', authenticate, me)
router.post('/logout-all', csrfProtection(), validate({ body: emptyBodySchema }), authenticate, auth.logoutAll)
router.post('/change-password', csrfProtection({ requiresBody: true }), validate({ body: changePasswordSchema }),
  authenticate, changePasswordLimiter, auth.changePassword)
export default router
