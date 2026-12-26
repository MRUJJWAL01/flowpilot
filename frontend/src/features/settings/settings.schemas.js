import { z } from 'zod'
import { nameSchema, currentPasswordSchema, passwordSchema } from '../auth/auth.schemas.js'

export const profileSchema = z.object({ name: nameSchema })
export const changePasswordSchema = z.object({
  currentPassword: currentPasswordSchema, newPassword: passwordSchema,
  confirmPassword: z.string().min(1, 'Confirm your new password.'),
}).refine((value) => value.newPassword === value.confirmPassword, {
  path: ['confirmPassword'], message: 'Passwords do not match.',
}).refine((value) => value.newPassword !== value.currentPassword, {
  path: ['newPassword'], message: 'Choose a different password.',
})
