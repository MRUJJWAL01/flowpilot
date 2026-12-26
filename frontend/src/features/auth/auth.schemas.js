import { z } from 'zod'
import { utf8Length } from '../../utils/validation.js'

export const nameSchema = z.string().trim().min(2, 'Enter at least 2 characters.').max(100, 'Use at most 100 characters.')
export const emailSchema = z.string().trim().toLowerCase().max(254, 'Use at most 254 characters.').pipe(z.email('Enter a valid email address.'))
export const currentPasswordSchema = z.string().min(1, 'Enter your password.')
  .refine((value) => utf8Length(value) <= 72, 'Use at most 72 UTF-8 bytes.')
export const passwordSchema = z.string().min(10, 'Use at least 10 characters.')
  .refine((value) => utf8Length(value) <= 72, 'Use at most 72 UTF-8 bytes.')
const confirmPassword = z.string().min(1, 'Confirm your password.')
export const loginSchema = z.object({ email: emailSchema, password: currentPasswordSchema })
export const registerSchema = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema, confirmPassword })
  .refine((value) => value.password === value.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' })
export const forgotPasswordSchema = z.object({ email: emailSchema })
export const resetPasswordSchema = z.object({ password: passwordSchema, confirmPassword })
  .refine((value) => value.password === value.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' })
