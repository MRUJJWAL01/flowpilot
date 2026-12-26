import { z } from 'zod'
import { ROLES } from '../constants/roles.js'
import { ACCOUNT_STATUS } from '../constants/accountStatus.js'

export const userIdSchema = z.object({ userId: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid user identifier') }).strict()
export const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(254).optional(),
  status: z.enum(Object.values(ACCOUNT_STATUS)).optional(),
  role: z.enum(Object.values(ROLES)).optional(),
  plan: z.enum(['FREE', 'PRO', 'BUSINESS']).optional(),
}).strict()
export const accountStatusSchema = z.object({ status: z.enum(Object.values(ACCOUNT_STATUS)) }).strict()
