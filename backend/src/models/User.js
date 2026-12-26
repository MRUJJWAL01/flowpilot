import mongoose from 'mongoose'
import { ROLES } from '../constants/roles.js'
import { ACCOUNT_STATUS } from '../constants/accountStatus.js'

const resetSchema = new mongoose.Schema({
  tokenHash: { type: String, select: false },
  expiresAt: { type: Date, select: false },
}, { _id: false })

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: Object.values(ROLES), default: ROLES.USER, required: true },
  status: { type: String, enum: Object.values(ACCOUNT_STATUS), default: ACCOUNT_STATUS.ACTIVE, required: true },
  authVersion: { type: Number, default: 0, min: 0, required: true },
  lastLoginAt: Date,
  passwordChangedAt: Date,
  passwordReset: { type: resetSchema, select: false },
  disabledAt: Date,
}, {
  timestamps: true,
  strict: 'throw',
  toJSON: { transform: (document, value) => {
    delete value.passwordHash
    delete value.passwordReset
    delete value.authVersion
    delete value.__v
    return value
  } },
})
userSchema.index({ email: 1 }, { unique: true })
userSchema.index({ createdAt: -1, _id: -1 })
userSchema.index({ 'passwordReset.tokenHash': 1 }, { sparse: true })

export const User = mongoose.models.User || mongoose.model('User', userSchema)
