import mongoose from 'mongoose'
import { PLAN_NAMES } from '../constants/plans.js'
import { SUBSCRIPTION_STATUS } from '../constants/billing.js'

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  plan: { type: String, enum: Object.values(PLAN_NAMES), default: 'FREE', required: true },
  status: { type: String, enum: Object.values(SUBSCRIPTION_STATUS), default: 'ACTIVE', required: true },
  billingProvider: { type: String, enum: ['mock', 'razorpay', 'stripe'], default: 'mock', required: true },
  providerCustomerId: { type: String, maxlength: 255 },
  providerSubscriptionId: { type: String, maxlength: 255 },
  providerPlanId: { type: String, maxlength: 255 },
  providerStatus: { type: String, maxlength: 40 },
  providerPaymentId: { type: String, maxlength: 255 },
  lastPaymentStatus: { type: String, maxlength: 40 },
  lastSyncedAt: Date, nextBillingAt: Date,
  pendingPlan: { type: String, enum: Object.values(PLAN_NAMES) }, pendingChangeAt: Date,
  operationToken: { type: String, maxlength: 64, select: false }, operationExpiresAt: Date,
  operationEventId: { type: mongoose.Schema.Types.ObjectId, ref: 'BillingEvent' },
  currentPeriodStart: Date,
  currentPeriodEnd: Date,
  cancelAtPeriodEnd: { type: Boolean, default: false },
  cancelledAt: Date,
  revision: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger, required: true },
}, { timestamps: true, strict: 'throw', versionKey: false })
schema.index({ userId: 1 }, { unique: true })
schema.index({ billingProvider: 1, providerSubscriptionId: 1 }, { unique: true, partialFilterExpression: { providerSubscriptionId: { $type: 'string' } } })
export const Subscription = mongoose.model('Subscription', schema)
