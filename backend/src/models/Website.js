import mongoose from 'mongoose'
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, trim: true, maxlength: 100, required: true },
  originalUrl: { type: String, maxlength: 4096, required: true },
  url: { type: String, maxlength: 4096, required: true },
  status: { type: String, enum: ['ACTIVE', 'PAUSED', 'DELETED'], default: 'ACTIVE', required: true },
  auditIntervalMinutes: { type: Number, min: 1, validate: Number.isSafeInteger, required: true },
  lastAuditAt: Date, nextAuditAt: Date, validatedAt: Date,
  createKey: { type: String, maxlength: 128, required: true, select: false },
  createPayloadHash: { type: String, maxlength: 64, required: true, select: false },
}, { timestamps: true, strict: 'throw', versionKey: false,
  toJSON: { transform: (_document, value) => { delete value.createKey; delete value.createPayloadHash; return value } } })
schema.index({ userId: 1, url: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['ACTIVE', 'PAUSED'] } } })
schema.index({ userId: 1, createKey: 1 }, { unique: true, partialFilterExpression: { createKey: { $type: 'string' } } })
schema.index({ status: 1, nextAuditAt: 1 })
schema.index({ userId: 1, status: 1, createdAt: 1, _id: 1 })
export const Website = mongoose.models.Website || mongoose.model('Website', schema)
