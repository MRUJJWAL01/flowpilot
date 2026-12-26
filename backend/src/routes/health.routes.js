import { Router } from 'express'
import { health, ready } from '../controllers/health.controller.js'

const router = Router()
router.get('/health', (req, res, next) => { res.set('Cache-Control', 'no-store'); next() }, health)
router.get('/ready', (req, res, next) => { res.set('Cache-Control', 'no-store'); next() }, ready)
export default router
