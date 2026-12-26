export const AUDIT_STATUS = Object.freeze({ QUEUED: 'QUEUED', RUNNING: 'RUNNING', COMPLETED: 'COMPLETED', FAILED: 'FAILED' })
export const AUDIT_CATEGORIES = Object.freeze(['SEO', 'PERFORMANCE', 'ACCESSIBILITY', 'BEST_PRACTICES'])
export const AUDIT_WEIGHTS = Object.freeze({ SEO: 0.35, PERFORMANCE: 0.30, ACCESSIBILITY: 0.20, BEST_PRACTICES: 0.15 })
export const AUDIT_SCORE_KEYS = Object.freeze({ SEO: 'seo', PERFORMANCE: 'performance', ACCESSIBILITY: 'accessibility', BEST_PRACTICES: 'bestPractices' })
export const AUDIT_LIMITS = Object.freeze({ pages: 6, links: 100, htmlBytes: 2097152, issues: 1000, checksPerPage: 64 })
export const AUDIT_SCORING_VERSION = 'html-v1'
