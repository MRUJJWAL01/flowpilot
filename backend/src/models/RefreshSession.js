import mongoose from 'mongoose'

const refreshSessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  currentTokenHash: { type: String, required: true, select: false },
  authVersion: { type: Number, required: true, min: 0 },
  rotationCounter: { type: Number, default: 0, required: true, min: 0 },
  userAgent: { type: String, maxlength: 256, default: '' },
  lastUsedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  revokeReason: { type: String, maxlength: 64, default: null },
}, {
  timestamps: true,
  strict: 'throw',
  toJSON: { transform: (document, value) => { delete value.currentTokenHash; delete value.__v; return value } },
})
refreshSessionSchema.index({ userId: 1, revokedAt: 1, authVersion: 1, expiresAt: 1 })
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const RefreshSession = mongoose.models.RefreshSession || mongoose.model('RefreshSession', refreshSessionSchema)
