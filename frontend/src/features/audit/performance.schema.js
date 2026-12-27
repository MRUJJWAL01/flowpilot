import { z } from 'zod'
const score=z.number().min(0).max(100)
const timestamp=z.iso.datetime().optional()
const metric=z.object({name:z.enum(['LCP','CLS','FCP','SPEED_INDEX','TBT','TTFB']),value:z.number().nonnegative(),unit:z.enum(['ms','unitless'])})
const field=z.object({source:z.enum(['PAGESPEED_CRUX','CRUX_API']),scope:z.enum(['PAGE','ORIGIN']),url:z.string(),fetchedAt:timestamp,
  status:z.enum(['AVAILABLE','PARTIAL','INSUFFICIENT_DATA','UNAVAILABLE']),collectionStart:timestamp,collectionEnd:timestamp,
  assessment:z.enum(['PASSED','FAILED','INSUFFICIENT_DATA']),metrics:z.array(metric.extend({name:z.enum(['LCP','INP','CLS']),percentile:z.literal(75),rating:z.enum(['GOOD','NEEDS_IMPROVEMENT','POOR'])})).max(3)})
const device=z.object({status:z.enum(['PENDING','AVAILABLE','UNAVAILABLE','FAILED']),fetchedAt:timestamp,measuredAt:timestamp,
  finalUrl:z.string().optional(),lighthouseVersion:z.string().optional(),sourceAuditId:z.string().nullable(),reused:z.boolean().optional(),
  errorCode:z.string().optional(),errorMessage:z.string().optional(),retryable:z.boolean().optional(),
  scores:z.object({performance:score.optional(),seo:score.optional(),accessibility:score.optional(),bestPractices:score.optional()}),
  labMetrics:z.array(metric).max(6),fieldData:z.array(field).max(2),opportunities:z.array(z.object({id:z.string(),title:z.string(),description:z.string().optional(),
    category:z.string(),score:z.number().optional(),displayValue:z.string().optional(),savingsMs:z.number().nonnegative().optional(),savingsBytes:z.number().nonnegative().optional()})).max(30)})
export const performanceSchema=z.object({status:z.enum(['DISABLED','PENDING','PROCESSING','COMPLETED','PARTIAL','FAILED']),requestedUrl:z.string().optional(),
  queuedAt:timestamp,startedAt:timestamp,completedAt:timestamp,attemptCount:z.number().int().nonnegative(),nextAttemptAt:timestamp,
  retryable:z.boolean(),errorCode:z.string().optional(),errorMessage:z.string().optional(),mobile:device.nullable(),desktop:device.nullable()})
