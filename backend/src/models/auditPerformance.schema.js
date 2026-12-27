import mongoose from 'mongoose'
const options = { _id: false, strict: 'throw' }
const text = (max) => ({ type: String, maxlength: max })
const positive = { type: Number, min: 0, validate: Number.isFinite }
const score = { type: Number, min: 0, max: 100 }
const bounded = (type, limit) => ({ type: [type], default: [], validate: value => value.length <= limit })
const labMetric = new mongoose.Schema({ name: { type: String, enum: ['LCP','CLS','FCP','SPEED_INDEX','TBT','TTFB'], required: true },
  value: { ...positive, required: true }, unit: { type: String, enum: ['ms','unitless'], required: true } }, options)
const fieldMetric = new mongoose.Schema({ name: { type: String, enum: ['LCP','INP','CLS'], required: true },
  value: { ...positive, required: true }, unit: { type: String, enum: ['ms','unitless'], required: true },
  percentile: { type: Number, enum: [75], required: true }, rating: { type: String, enum: ['GOOD','NEEDS_IMPROVEMENT','POOR'], required: true } }, options)
const fieldData = new mongoose.Schema({ source: { type: String, enum: ['PAGESPEED_CRUX','CRUX_API'], required: true },
  scope: { type: String, enum: ['PAGE','ORIGIN'], required: true }, url: { ...text(4096), required: true }, fetchedAt: Date,
  status: { type: String, enum: ['AVAILABLE','PARTIAL','INSUFFICIENT_DATA','UNAVAILABLE'], required: true },
  collectionStart: Date, collectionEnd: Date,
  assessment: { type: String, enum: ['PASSED','FAILED','INSUFFICIENT_DATA'], required: true }, metrics: bounded(fieldMetric,3) }, options)
const opportunity = new mongoose.Schema({ id: { ...text(100), required: true }, title: { ...text(200), required: true },
  description: text(1000), category: { type: String, enum: ['SEO','PERFORMANCE','ACCESSIBILITY','BEST_PRACTICES'], required: true },
  score: { type: Number, min:0, max:1 }, displayValue: text(300), savingsMs: positive, savingsBytes: positive }, options)
const scores = new mongoose.Schema({ performance: score, accessibility: score, bestPractices: score, seo: score }, options)
const device = new mongoose.Schema({ status: { type: String, enum: ['PENDING','AVAILABLE','UNAVAILABLE','FAILED'], required: true },
  fetchedAt: Date, measuredAt: Date, finalUrl: text(4096), lighthouseVersion: text(100), sourceAuditId: { type: mongoose.Schema.Types.ObjectId, ref:'AuditRun' },
  reused: { type:Boolean,default:false }, scores: { type:scores,default:undefined }, labMetrics: bounded(labMetric,6),
  opportunities: bounded(opportunity,30), fieldData: bounded(fieldData,2),
  errorCode:text(100),errorMessage:text(300),retryable:{type:Boolean,default:false} },options)
export const auditPerformanceSchema = new mongoose.Schema({ status: { type:String,enum:['DISABLED','PENDING','PROCESSING','COMPLETED','PARTIAL','FAILED'],required:true },
  requestedUrl:text(4096),queuedAt:Date,startedAt:Date,completedAt:Date,attemptCount:{type:Number,min:0,max:3,validate:Number.isSafeInteger,default:0},
  nextAttemptAt:Date,retryable:{type:Boolean,default:false},errorCode:text(100),errorMessage:text(300),
  executionToken:{...text(64),select:false},leaseExpiresAt:{type:Date,select:false},
  mobile:{type:device,default:undefined},desktop:{type:device,default:undefined} },options)
