import { serializePerformance } from '../performance/performance.service.js'
import { AUDIT_LIMITS, AUDIT_SCORING_VERSION, AUDIT_CATEGORIES } from '../../constants/audit.js'
import { createCheckRecorder } from './checks.service.js'
import { calculateAuditScores } from './scoring.service.js'
import { AuditError } from './auditErrors.js'
import { env } from '../../config/env.js'
import { retryAt } from './schedulePolicy.service.js'

export const AUDIT_LIMITATIONS = Object.freeze([
  'HTML checks do not execute JavaScript or measure rendered layout.',
  'FlowPilot performance checks describe HTTP and HTML; optional Google lab and field measurements are reported separately.',
  'Accessibility findings are limited automated HTML checks, not WCAG certification.',
  'Only the homepage and up to five eligible internal pages are examined.',
  'Broken-link findings cover the crawled sample, not every link on the website.',
  'Length, timing, size and document-structure thresholds are review heuristics, not ranking or compliance guarantees.',
  'Unmeasured checks are listed separately and do not count as passes; a category with no measured checks scores zero.',
])
function uniqueCheck(pages, metric, code, title, recommendation) {
  const counts = new Map()
  const key = (page) => (page.metrics?.[metric] || '').toLowerCase().replace(/\s+/g, ' ').trim()
  for (const page of pages) if (page.success && key(page)) counts.set(key(page), (counts.get(key(page)) || 0) + 1)
  for (const page of pages) {
    if (!page.success) continue
    const result = createCheckRecorder(page.url)
    result.record(code, 'SEO', key(page) ? counts.get(key(page)) === 1 : null, title,
      key(page) ? counts.get(key(page)) + ' matching pages in the crawl sample' : 'No value to compare', recommendation, 'LOW')
    page.checks.push(...result.checks)
    page.issues.push(...result.issues)
  }
}
export function buildAuditReport({ websiteUrl, pages, robots, sitemap, auditDate = new Date() }) {
  if (!pages?.length || pages.length > AUDIT_LIMITS.pages || !pages[0].success) {
    throw new AuditError('HOMEPAGE_UNAVAILABLE', 'The homepage could not be audited successfully')
  }
  const copies = pages.map((page) => ({ ...page, checks: [...(page.checks || [])], issues: [...(page.issues || [])] }))
  uniqueCheck(copies, 'title', 'TITLE_UNIQUE', 'Unique title within the crawl sample', 'Use a meaningful page-specific title where the content differs.')
  uniqueCheck(copies, 'description', 'DESCRIPTION_UNIQUE', 'Unique description within the crawl sample', 'Review repeated descriptions across distinct pages.')
  const site = createCheckRecorder(websiteUrl)
  for (const [name, observation] of [['robots.txt', robots], ['sitemap.xml', sitemap]]) {
    const available = observation?.available
    site.record(name === 'robots.txt' ? 'ROBOTS_AVAILABLE' : 'SITEMAP_AVAILABLE', 'BEST_PRACTICES',
      typeof available === 'boolean' ? available : null, name + ' availability',
      observation?.evidence || (typeof available === 'boolean' ? (available ? 'Available' : 'Unavailable') : 'Not measured'),
      'Review ' + name + ' availability and intended crawler configuration.', 'LOW')
  }
  const failed = copies.filter((page) => !page.success).length
  site.record('CRAWL_COVERAGE', 'BEST_PRACTICES', failed === 0, 'Crawl sample availability', failed + ' failed pages in the inspected sample',
    'Review the failed page results; this score covers only the successfully measured sample.', 'MEDIUM')
  copies[0].checks.push(...site.checks)
  copies[0].issues.push(...site.issues)
  const scores = calculateAuditScores(copies)
  return { overallScore: scores.overallScore, categoryScores: scores.categoryScores,
    crawledPages: copies.map(({ url, success, metrics, checks, failureCode, errorMessage }) => ({
      url, success, metrics, checks, ...(failureCode ? { failureCode, errorMessage } : {}) })),
    issues: copies.flatMap((page) => page.issues).slice(0, AUDIT_LIMITS.issues),
    report: { websiteUrl, auditDate: new Date(auditDate), totalPages: copies.length,
      successfulPages: copies.filter((page) => page.success).length, failedPages: copies.filter((page) => !page.success).length,
      scoringVersion: AUDIT_SCORING_VERSION, limitations: [...AUDIT_LIMITATIONS] } }
}
export function serializeAuditReport(run) {
  const pages = run.crawledPages || []
  const issues = run.issues || []
  const checks = pages.flatMap((page) => (page.checks || []).map((check) => ({ ...check, affectedPage: page.url })))
  return { id: String(run._id), websiteId: String(run.websiteId), status: run.status, trigger: run.trigger,
    createdAt: run.createdAt || null, attemptCount: run.attemptCount || 0, nextRetryAt: retryAt(run, env.jobs),
    startedAt: run.startedAt || null, completedAt: run.completedAt || null, durationMs: run.durationMs ?? null,
    overallScore: run.overallScore ?? null, categoryScores: run.categoryScores || null,
    report: run.report || null, performance: serializePerformance(run.performance), crawledPages: pages, issues,
    issuesByCategory: Object.fromEntries(AUDIT_CATEGORIES.map((category) => [category, issues.filter((issue) => issue.category === category)])),
    passedChecks: checks.filter((check) => check.status === 'PASSED'), failedChecks: checks.filter((check) => check.status === 'FAILED'),
    unmeasuredChecks: checks.filter((check) => check.status === 'UNMEASURED'), coverage: calculateAuditScores(pages).coverage,
    failureCode: run.failureCode || null, errorMessage: run.errorMessage || null, retryable: run.retryable || false }
}
