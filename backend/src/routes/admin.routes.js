import { z } from 'zod'
import { administrative } from '../controllers/dashboard.controller.js'
import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { authorize } from '../middleware/authorize.middleware.js'
import { csrfProtection, noStore } from '../middleware/csrf.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { ROLES } from '../constants/roles.js'
import { adminUsersQuerySchema, userIdSchema, accountStatusSchema } from '../validators/admin.validator.js'
import { list, detail, updateStatus } from '../controllers/admin.controller.js'

const router = Router()
router.use(noStore, authenticate, authorize(ROLES.ADMIN))
router.get('/dashboard', validate({ query: z.strictObject({}), params: z.strictObject({}) }), administrative)
router.get('/users', validate({ query: adminUsersQuerySchema }), list)
router.get('/users/:userId', validate({ params: userIdSchema }), detail)
router.patch('/users/:userId/status', csrfProtection({ requiresBody: true }),
  validate({ params: userIdSchema, body: accountStatusSchema }), updateStatus)
export default router
