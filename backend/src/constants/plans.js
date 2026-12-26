export const PLAN_NAMES = Object.freeze({ FREE: 'FREE', PRO: 'PRO', BUSINESS: 'BUSINESS' })

// null explicitly means unlimited websites. Never trust capabilities supplied by a client.
export const PLANS = Object.freeze({
  FREE: Object.freeze({ maxWebsites: 1, minAuditIntervalMinutes: 1440, aiEnabled: false, jobPriority: 'normal' }),
  PRO: Object.freeze({ maxWebsites: 10, minAuditIntervalMinutes: 60, aiEnabled: true, jobPriority: 'normal' }),
  BUSINESS: Object.freeze({ maxWebsites: null, minAuditIntervalMinutes: 15, aiEnabled: true, jobPriority: 'high' }),
})
