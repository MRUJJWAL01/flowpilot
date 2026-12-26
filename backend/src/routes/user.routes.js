import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { csrfProtection, noStore } from '../middleware/csrf.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { updateProfileSchema } from '../validators/user.validator.js'
import { updateMe } from '../controllers/user.controller.js'

const router = Router()
router.use(noStore, authenticate)
router.patch('/me', csrfProtection({ requiresBody: true }), validate({ body: updateProfileSchema }), updateMe)
export default router
