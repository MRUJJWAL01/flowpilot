import { z } from 'zod'
export const websiteId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid website identifier').transform((value) => value.toLowerCase())
const fields = { name: z.string().trim().min(1, 'Enter a website name').max(100),
  url: z.string().trim().min(1, 'Enter a website URL').max(4096), auditIntervalMinutes: z.number().int().positive() }
export const createWebsiteSchema = z.strictObject(fields)
export const updateWebsiteSchema = z.strictObject(fields).partial().refine((value) => Object.keys(value).length > 0, 'Provide a website field to update')
export const websiteParams = z.strictObject({ websiteId })
export const websiteQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20), search: z.string().trim().max(100).optional(), status: z.enum(['ACTIVE', 'PAUSED']).optional() })
