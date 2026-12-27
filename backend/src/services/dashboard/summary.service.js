import mongoose from 'mongoose'
import { reconcileWebsiteEntitlements } from '../billing/websiteEntitlements.service.js'
import { AuditRun } from '../../models/AuditRun.js'
import { User } from '../../models/User.js'
import { Subscription } from '../../models/Subscription.js'
import { getCurrentSubscription } from '../billing/subscription.service.js'
import { env } from '../../config/env.js'
import { logs } from '../../config/logger.js'

export function effectivePlanStages() {
  return [{ $lookup: { from: Subscription.collection.name, localField: '_id', foreignField: 'userId', as: 'subscriptionRows' } },
    { $set: { subscriptionRow: { $arrayElemAt: ['$subscriptionRows', 0] } } },
    { $set: { plan: { $cond: [{ $and: [{ $eq: ['$subscriptionRow.status', 'ACTIVE'] },
      { $gt: ['$subscriptionRow.currentPeriodEnd', '$$NOW'] }, { $in: ['$subscriptionRow.plan', ['PRO', 'BUSINESS']] }] },
    '$subscriptionRow.plan', 'FREE'] } } }]
}
async function auditCounts(filter) {
  const values = await AuditRun.aggregate([{ $match: filter }, { $group: { _id: '$status', count: { $sum: 1 } } }])
  const counts = Object.fromEntries(values.map((value) => [value._id, value.count]))
  return { total: values.reduce((sum, value) => sum + value.count, 0), completed: counts.COMPLETED || 0,
    failed: counts.FAILED || 0, queued: counts.QUEUED || 0, running: counts.RUNNING || 0 }
}
export async function userDashboard(userId) {
  await reconcileWebsiteEntitlements(userId)
  const owner = new mongoose.Types.ObjectId(userId)
  const Website = mongoose.models.Website
  const [counts, subscription, latest, recent, websites, upcoming] = await Promise.all([
    auditCounts({ userId: owner }), getCurrentSubscription(userId),
    AuditRun.aggregate([{ $match: { userId: owner, status: 'COMPLETED' } },
      { $sort: { websiteId: 1, completedAt: -1, createdAt: -1, _id: -1 } },
      { $group: { _id: '$websiteId', audit: { $first: '$$ROOT' } } },
      { $project: { _id: 0, websiteId: '$_id', auditId: '$audit._id', overallScore: '$audit.overallScore',
        url: '$audit.report.websiteUrl', completedAt: '$audit.completedAt',
        highPriorityIssues: { $size: { $filter: { input: '$audit.issues', as: 'issue', cond: { $eq: ['$$issue.severity', 'HIGH'] } } } },
        aiCount: { $cond: [{ $eq: ['$audit.ai.status', 'COMPLETED'] }, { $size: { $ifNull: ['$audit.ai.recommendations', []] } }, 0] },
        aiHighCount: { $size: { $filter: { input: { $cond: [{ $eq: ['$audit.ai.status', 'COMPLETED'] },
          { $ifNull: ['$audit.ai.recommendations', []] }, []] }, as: 'item', cond: { $eq: ['$$item.priority', 'HIGH'] } } } },
        aiGeneratedAt: '$audit.ai.generatedAt' } }]),
    AuditRun.find({ userId }).select('websiteId status createdAt completedAt overallScore').sort({ createdAt: -1, _id: -1 }).limit(10).lean(),
    Website ? Website.aggregate([{ $match: { userId: owner, status: { $ne: 'DELETED' } } },
      { $group: { _id: '$status', count: { $sum: 1 } } }]) : null,
    Website ? Website.find({ userId, status: 'ACTIVE', nextAuditAt: { $type: 'date' } })
      .select('_id url nextAuditAt').sort({ nextAuditAt: 1, _id: 1 }).limit(5).lean() : null,
  ])
  const measured = latest.filter((run) => Number.isFinite(run.overallScore))
  const websiteCounts = websites ? { total: websites.reduce((sum, value) => sum + value.count, 0),
    active: websites.find((value) => value._id === 'ACTIVE')?.count || 0,
    paused: websites.find((value) => value._id === 'PAUSED')?.count || 0 } : null
  const latestAI = subscription.entitlements.aiEnabled ? latest.filter((run) => run.aiGeneratedAt)
    .sort((a, b) => new Date(b.aiGeneratedAt) - new Date(a.aiGeneratedAt))[0] : null
  const summary = { websites: websiteCounts, audits: counts,
    averageLatestScore: measured.length ? Math.round(measured.reduce((sum, run) => sum + run.overallScore, 0) / measured.length) : null,
    highPriorityIssues: latest.reduce((sum, run) => sum + run.highPriorityIssues, 0), ...subscription,
    usage: { current: websiteCounts?.active ?? null, limit: subscription.entitlements.maxWebsites },
    upcoming: upcoming?.map((site) => ({ websiteId: String(site._id), url: site.url, nextAuditAt: site.nextAuditAt })) ?? null,
    recent: recent.map((run) => ({ id: String(run._id), websiteId: String(run.websiteId), status: run.status,
      createdAt: run.createdAt, completedAt: run.completedAt || null, overallScore: run.overallScore ?? null })),
    latestScores: latest.slice(0, 20).map((run) => ({ auditId: String(run.auditId), websiteId: String(run.websiteId),
      url: run.url || null, overallScore: run.overallScore ?? null, completedAt: run.completedAt || null })),
    ai: { eligible: subscription.entitlements.aiEnabled, recommendations: subscription.entitlements.aiEnabled ?
      latest.reduce((sum, run) => sum + run.aiCount, 0) : null, highPriority: subscription.entitlements.aiEnabled ?
      latest.reduce((sum, run) => sum + run.aiHighCount, 0) : null,
      latest: latestAI ? { auditId: String(latestAI.auditId), websiteId: String(latestAI.websiteId), generatedAt: latestAI.aiGeneratedAt } : null },
  }
  logs.info('Owner dashboard aggregated')
  return summary
}
export async function adminDashboard() {
  const Website = mongoose.models.Website
  const [users, plans, audits, websites, ai] = await Promise.all([
    User.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    User.aggregate([...effectivePlanStages(), { $group: { _id: '$plan', count: { $sum: 1 } } }]),
    auditCounts({}), Website ? Website.countDocuments({ status: { $ne: 'DELETED' } }) : null,
    AuditRun.aggregate([{ $match: { status: 'COMPLETED', 'ai.status': { $in: ['PENDING', 'PROCESSING'] } } },
      { $group: { _id: '$ai.status', count: { $sum: 1 } } }]),
  ])
  logs.info('Administrative dashboard aggregated')
  return { users: { total: users.reduce((sum, value) => sum + value.count, 0),
    active: users.find((value) => value._id === 'ACTIVE')?.count || 0,
    disabled: users.find((value) => value._id === 'DISABLED')?.count || 0 },
    plans: Object.fromEntries(['FREE', 'PRO', 'BUSINESS'].map((plan) => [plan, plans.find((value) => value._id === plan)?.count || 0])),
    websites, audits, jobs: { schedulerEnabled: env.jobs.enabled, websiteIntegrationLoaded: Boolean(Website),
      aiPending: ai.find((value) => value._id === 'PENDING')?.count || 0,
      aiProcessing: ai.find((value) => value._id === 'PROCESSING')?.count || 0 } }
}
