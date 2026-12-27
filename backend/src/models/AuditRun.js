import mongoose from 'mongoose'
import { auditPerformanceSchema } from './auditPerformance.schema.js'
import { auditAISchema } from './auditAI.schema.js'
import { AUDIT_STATUS, AUDIT_CATEGORIES, AUDIT_LIMITS } from '../constants/audit.js'

const numeric = { type: Number, min: 0, validate: Number.isSafeInteger }
const score = { type: Number, min: 0, max: 100 }
const text = (max) => ({ type: String, maxlength: max })
const options = { _id: false, strict: 'throw' }
const checkSchema = new mongoose.Schema({
  code: { type: String, required: true, maxlength: 100 },
  category: { type: String, enum: AUDIT_CATEGORIES, required: true },
  status: { type: String, enum: ['PASSED', 'FAILED', 'UNMEASURED'], required: true },
  title: { type: String, required: true, maxlength: 200 },
  evidence: text(400),
}, options)
const issueSchema = new mongoose.Schema({
  code: { type: String, required: true, maxlength: 100 },
  category: { type: String, enum: AUDIT_CATEGORIES, required: true },
  severity: { type: String, enum: ['HIGH', 'MEDIUM', 'LOW'], required: true },
  title: { type: String, required: true, maxlength: 200 },
  description: { type: String, required: true, maxlength: 1000 },
  affectedPage: { type: String, required: true, maxlength: 4096 },
  evidence: text(400),
  recommendation: { type: String, required: true, maxlength: 1000 },
}, options)
const metricSchema = new mongoose.Schema({
  httpStatus: { type: Number, min: 100, max: 599, validate: Number.isSafeInteger },
  https: Boolean, responseTimeMs: numeric, downloadedBytes: numeric, htmlBytes: numeric,
  redirectCount: numeric, compression: { type: String, enum: ['gzip', 'deflate', 'br', 'identity', 'unknown'] },
  title: text(2000), titleLength: numeric, description: text(4000), descriptionLength: numeric,
  h1Count: numeric, headingCount: numeric, headingIssues: numeric,
  canonicalUrl: text(4096), robotsDirectives: text(1000), language: text(100), viewport: text(1000),
  internalLinkCount: numeric, externalLinkCount: numeric, imageCount: numeric, missingAltCount: numeric,
  emptyLinkCount: numeric, unlabeledControlCount: numeric, scriptCount: numeric, stylesheetCount: numeric,
  jsonLdCount: numeric, invalidJsonLdCount: numeric, schemaMarkupCount: numeric,
}, options)
const pageSchema = new mongoose.Schema({
  url: { type: String, required: true, maxlength: 4096 },
  success: { type: Boolean, required: true },
  metrics: { type: metricSchema, default: undefined },
  checks: { type: [checkSchema], default: [], validate: (value) => value.length <= AUDIT_LIMITS.checksPerPage },
  failureCode: text(100), errorMessage: text(300),
}, options)
const reportSchema = new mongoose.Schema({
  websiteUrl: { type: String, required: true, maxlength: 4096 },
  auditDate: { type: Date, required: true },
  totalPages: { ...numeric, min: 1, max: AUDIT_LIMITS.pages, required: true },
  successfulPages: { ...numeric, max: AUDIT_LIMITS.pages, required: true },
  failedPages: { ...numeric, max: AUDIT_LIMITS.pages, required: true },
  scoringVersion: { type: String, required: true, maxlength: 40 },
  limitations: { type: [{ type: String, maxlength: 500 }], validate: (value) => value.length <= 20 },
}, options)
const categorySchema = new mongoose.Schema({ seo: score, performance: score, accessibility: score, bestPractices: score }, options)
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true },
  runKey: { type: String, required: true, maxlength: 200 },
  trigger: { type: String, enum: ['MANUAL', 'SCHEDULED'], required: true },
  status: { type: String, enum: Object.values(AUDIT_STATUS), default: 'QUEUED', required: true },
  startedAt: Date, completedAt: Date, durationMs: numeric,
  attemptCount: { ...numeric, default: 0, required: true },
  overallScore: score,
  categoryScores: { type: categorySchema, default: undefined },
  crawledPages: { type: [pageSchema], default: [], validate: (value) => value.length <= AUDIT_LIMITS.pages },
  issues: { type: [issueSchema], default: [], validate: (value) => value.length <= AUDIT_LIMITS.issues },
  report: { type: reportSchema, default: undefined },
  errorMessage: text(300), failureCode: text(100),
  retryable: { type: Boolean, default: false },
  executionToken: { type: String, select: false, maxlength: 64 },
  leaseExpiresAt: Date,
  ai: { type: auditAISchema, default: undefined },
  performance: { type: auditPerformanceSchema, default: undefined },
}, { timestamps: true, strict: 'throw', versionKey: false,
  toJSON: { transform: (_document, value) => { delete value.executionToken; if (value.performance) { delete value.performance.executionToken; delete value.performance.leaseExpiresAt }; if (value.ai) { delete value.ai.executionToken; delete value.ai.retryKeys }; return value } } })
schema.index({ runKey: 1 }, { unique: true })
schema.index({ websiteId: 1 }, { unique: true, name: 'one_active_audit_per_website',
  partialFilterExpression: { status: { $in: ['QUEUED', 'RUNNING'] } } })
schema.index({ userId: 1, websiteId: 1, createdAt: -1, _id: -1 })
schema.index({ status: 1, leaseExpiresAt: 1 })
schema.index({ 'ai.status': 1, 'ai.nextAttemptAt': 1, 'ai.leaseExpiresAt': 1 })
schema.index({ userId: 1, 'ai.retryKeys': 1 }, { unique: true, name: 'unique_ai_retry_key_per_owner',
  partialFilterExpression: { 'ai.retryKeys.0': { $exists: true } } })
schema.index({ 'performance.status': 1, 'performance.nextAttemptAt': 1, 'performance.leaseExpiresAt': 1 })
schema.index({ userId: 1, websiteId: 1, 'performance.requestedUrl': 1, 'performance.completedAt': -1 })
export const AuditRun = mongoose.models.AuditRun || mongoose.model('AuditRun', schema)
