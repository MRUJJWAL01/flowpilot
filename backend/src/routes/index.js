import dashboardRoutes from './dashboard.routes.js'
import { Router } from 'express'
import healthRoutes from './health.routes.js'
import authRoutes from './auth.routes.js'
import userRoutes from './user.routes.js'
import adminRoutes from './admin.routes.js'
import billingRoutes from './billing.routes.js'
import auditRoutes from './audit.routes.js'
import websiteRoutes from './website.routes.js'

const router = Router()
router.use(healthRoutes)
router.use('/auth', authRoutes)
router.use('/users', userRoutes)
router.use('/dashboard', dashboardRoutes)
router.use('/admin', adminRoutes)
router.use('/billing', billingRoutes)
router.use('/websites/:websiteId/audits', auditRoutes)
router.use('/websites', websiteRoutes)
export default router
