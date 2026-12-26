import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/auth.middleware.js'
import { noStore } from '../middleware/csrf.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { summary } from '../controllers/dashboard.controller.js'

const router = Router()
router.use(noStore, authenticate)
router.get('/summary', validate({ query: z.strictObject({}), params: z.strictObject({}) }), summary)
export default router
