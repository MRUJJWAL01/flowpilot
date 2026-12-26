import { z } from 'zod'
import { logs } from '../utils/logs.js'

const schema = z.object({
  VITE_API_BASE_URL: z.string().default('http://localhost:5000/api/v1').refine((value) => {
    if (/^\/(?!\/)[^?#\\\s]*$/.test(value)) return true
    try {
      const url = new URL(value)
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
    } catch {
      return false
    }
  }),
  VITE_API_TIMEOUT_MS: z.coerce.number().int().min(100).max(120000).default(10000),
})

const result = schema.safeParse(import.meta.env)
if (!result.success) {
  logs.error('Invalid frontend configuration')
  throw new Error('Invalid frontend configuration. Check VITE_API_BASE_URL and VITE_API_TIMEOUT_MS.')
}
logs.info('Frontend configuration validated')

export const env = Object.freeze({
  apiBaseUrl: result.data.VITE_API_BASE_URL.replace(/\/$/, ''),
  apiTimeoutMs: result.data.VITE_API_TIMEOUT_MS,
})
