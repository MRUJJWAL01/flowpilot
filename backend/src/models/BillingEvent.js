import mongoose from 'mongoose'
import { PLAN_NAMES } from '../constants/plans.js'
import { SUBSCRIPTION_STATUS, BILLING_EVENTS, CHECKOUT_OUTCOMES } from '../constants/billing.js'

const integer = { type: Number, min: 0, validate: Number.isSafeInteger }
const schema = new mongoose.Schema({
  provider: { type: String, enum: ['mock', 'razorpay', 'stripe'], required: true },
  providerEventId: { type: String, required: true, maxlength: 128 },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  eventType: { type: String, enum: Object.values(BILLING_EVENTS), required: true },
  payloadHash: { type: String, required: true, minlength: 64, maxlength: 64, select: false },
  processingStatus: { type: String, enum: ['PENDING', 'PROCESSING', 'UNCERTAIN', 'READY', 'FAILED', 'PROCESSED'], default: 'PROCESSED', required: true },
  receivedAt: { type: Date, required: true },
  processedAt: Date,
  retryCount: { ...integer, default: 0 },
  errorMessage: { type: String, maxlength: 200 },
  plan: { type: String, enum: Object.values(PLAN_NAMES), required: true },
  amountPaisa: { ...integer, required: true },
  currency: { type: String, enum: ['INR'], default: 'INR', required: true },
  checkoutId: { type: mongoose.Schema.Types.ObjectId, ref: 'BillingEvent' },
  expectedRevision: { ...integer, required: true },
  providerSubscriptionId: { type: String, maxlength: 255 },
  providerPlanId: { type: String, maxlength: 255 }, providerPaymentId: { type: String, maxlength: 255 },
  providerStatus: { type: String, maxlength: 40 }, providerEventName: { type: String, maxlength: 100 },
  externalAttemptedAt: Date,
  resultBillingProvider: { type: String, enum: ['mock', 'razorpay', 'stripe'] },
  resultProviderSubscriptionId: { type: String, maxlength: 255 }, resultProviderStatus: { type: String, maxlength: 40 },
  resultCancelAtPeriodEnd: Boolean, resultPendingPlan: { type: String, enum: Object.values(PLAN_NAMES) }, resultPendingChangeAt: Date,
  expiresAt: Date,
  checkoutOutcome: { type: String, enum: Object.values(CHECKOUT_OUTCOMES) },
  resultPlan: { type: String, enum: Object.values(PLAN_NAMES) },
  resultStatus: { type: String, enum: Object.values(SUBSCRIPTION_STATUS) },
  resultRevision: integer,
  resultCurrentPeriodStart: Date,
  resultCurrentPeriodEnd: Date,
  resultCancelledAt: Date,
}, { timestamps: true, strict: 'throw', versionKey: false })
schema.index({ provider: 1, providerEventId: 1 }, { unique: true })
schema.index({ userId: 1, receivedAt: -1 })
schema.index({ userId: 1 }, { unique: true, name: 'one_pending_razorpay_checkout', partialFilterExpression: {
  provider: 'razorpay', eventType: 'CHECKOUT_CREATED', processingStatus: { $in: ['PENDING', 'PROCESSING', 'UNCERTAIN', 'READY'] } } })
schema.index({ provider: 1, providerPaymentId: 1 }, { unique: true, name: 'one_confirmed_provider_payment',
  partialFilterExpression: { eventType: 'PAYMENT_CONFIRMED', providerPaymentId: { $type: 'string' } } })
schema.index({ provider: 1, providerSubscriptionId: 1, createdAt: -1 })
export const BillingEvent = mongoose.model('BillingEvent', schema)
