import mongoose from 'mongoose'

const text = (max) => ({ type: String, maxlength: max })
const recommendation = new mongoose.Schema({
  findingCode: { ...text(128), required: true }, title: { ...text(200), required: true },
  category: { type: String, enum: ['SEO', 'PERFORMANCE', 'ACCESSIBILITY', 'CONTENT', 'BEST_PRACTICES'], required: true },
  priority: { type: String, enum: ['HIGH', 'MEDIUM', 'LOW'], required: true },
  affectedPage: { ...text(4096), required: true }, problem: { ...text(1000), required: true },
  evidence: { ...text(1000), required: true }, recommendedAction: { ...text(2000), required: true },
  expectedBenefit: { ...text(1000), required: true },
  difficulty: { type: String, enum: ['EASY', 'MEDIUM', 'HARD'], required: true },
}, { _id: false, strict: 'throw' })
export const auditAISchema = new mongoose.Schema({
  status: { type: String, enum: ['NOT_ELIGIBLE', 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'], required: true },
  summary: text(2000), recommendations: { type: [recommendation], default: [], validate: (value) => value.length <= 20 },
  provider: { type: String, enum: ['openrouter'] }, model: text(200), generatedAt: Date,
  attemptCount: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  errorCode: text(100), errorMessage: text(300), retryable: { type: Boolean, default: false },
  nextAttemptAt: Date, executionToken: { ...text(64), select: false }, leaseExpiresAt: Date,
  retryKeys: { type: [{ type: String, maxlength: 128 }], default: [], select: false, validate: (value) => value.length <= 20 },
}, { _id: false, strict: 'throw' })
