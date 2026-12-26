import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/auth.middleware.js'
import { csrfProtection, noStore } from '../middleware/csrf.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { history, latest, details, run } from '../controllers/audit.controller.js'

import { suggestions, retry } from '../controllers/ai.controller.js'

const router = Router({ mergeParams: true })
const id = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier').transform((value) => value.toLowerCase())
const website = z.strictObject({ websiteId: id })
const empty = z.strictObject({})
router.use(noStore, authenticate)
router.get('/', validate({ params: website, query: z.strictObject({
  page: z.coerce.number().int().min(1).max(1000000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20),
}) }), history)
router.post('/run', csrfProtection({ requiresBody: true }), validate({ params: website, body: empty, query: empty }), run)
router.get('/latest', validate({ params: website, query: empty }), latest)
router.get('/:auditId/suggestions', validate({ params: website.extend({ auditId: id }), query: empty }), suggestions)
router.post('/:auditId/suggestions/retry', csrfProtection({ requiresBody: true }),
  validate({ params: website.extend({ auditId: id }), query: empty, body: empty }), retry)
router.get('/:auditId', validate({ params: website.extend({ auditId: id }), query: empty }), details)
export default router
