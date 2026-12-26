import { z } from 'zod'
import { nameSchema } from './auth.validator.js'

export const updateProfileSchema = z.object({ name: nameSchema }).strict()
