import { z } from 'zod'
import { performanceFindings } from '../performance/normalizePerformance.js'
import { AIError } from './aiErrors.js'

const text = (max) => z.string().trim().min(1).max(max)
export const recommendationSchema = z.strictObject({
  findingCode: text(128), title: text(200),
  category: z.enum(['SEO', 'PERFORMANCE', 'ACCESSIBILITY', 'CONTENT', 'BEST_PRACTICES']),
  priority: z.enum(['HIGH', 'MEDIUM', 'LOW']), affectedPage: text(4096), problem: text(1000),
  evidence: text(1000), recommendedAction: text(2000), expectedBenefit: text(1000),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
})
export const suggestionsSchema = z.strictObject({ summary: text(2000), recommendations: z.array(recommendationSchema).max(20) })
export const suggestionsJsonSchema = z.toJSONSchema(suggestionsSchema)
const metrics = ['httpStatus', 'responseTimeMs', 'downloadedBytes', 'htmlBytes', 'redirectCount', 'titleLength',
  'descriptionLength', 'h1Count', 'headingCount', 'headingIssues', 'internalLinkCount', 'externalLinkCount',
  'imageCount', 'missingAltCount', 'emptyLinkCount', 'unlabeledControlCount', 'scriptCount', 'stylesheetCount',
  'jsonLdCount', 'invalidJsonLdCount', 'schemaMarkupCount']
function plain(value, max) {
  return String(value || '').replace(/<[^>]*>/g, '').replace(/\p{Cc}/gu, ' ')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]')
    .replace(/\b(?:sk-[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_.-]{20,})\b/g, '[redacted]')
    .replace(/\s+/g, ' ').trim().slice(0, max)
}
function publicPage(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return null
    url.username = ''; url.password = ''; url.search = ''; url.hash = ''
    url.pathname = url.pathname.split('/').map((segment) => {
      let decoded
      try { decoded = decodeURIComponent(segment) } catch { return 'redacted' }
      return /@|[A-Za-z0-9_-]{32,}/.test(decoded) ? 'redacted' : segment
    }).join('/')
    return url.href.slice(0, 4096)
  } catch { return null }
}
export function prepareAIReport(audit) {
  if (audit.status !== 'COMPLETED' || !audit.report || !Number.isFinite(audit.overallScore)) {
    throw new AIError('AUDIT_INCOMPLETE', 'Complete the audit before requesting suggestions')
  }
  const googleFindings = performanceFindings(audit.performance).slice(0,20)
  const selected = [...(audit.issues || []).slice(0,50-googleFindings.length),...googleFindings]
  const findings = selected.flatMap((issue, index) => {
    const affectedPage = publicPage(issue.affectedPage)
    return affectedPage ? [{ findingCode: issue.code + ':' + index, category: issue.category, priority: issue.severity,
      title: plain(issue.title, 200), affectedPage, problem: plain(issue.description, 1000),
      evidence: plain(issue.evidence || issue.description, 1000) }] : []
  })
  const pages = (audit.crawledPages || []).filter((page) => page.success).slice(0, 6).flatMap((page) => {
    const url = publicPage(page.url)
    return url ? [{ url, metrics: Object.fromEntries(metrics.filter((key) =>
      Number.isFinite(page.metrics?.[key]) && page.metrics[key] >= 0).map((key) => [key, page.metrics[key]])),
    ...(typeof page.metrics?.https === 'boolean' ? { https: page.metrics.https } : {}) }] : []
  })
  const scores = Object.fromEntries(['seo', 'performance', 'accessibility', 'bestPractices']
    .filter((key) => Number.isFinite(audit.categoryScores?.[key])).map((key) => [key, audit.categoryScores[key]]))
  const input = { overallScore: audit.overallScore, categoryScores: scores, findings, pages,
    limitations: ['At most 50 saved findings and six HTML pages are included. Unmeasured metrics are omitted.'] }
  if (audit.performance) input.performance = {
    status: audit.performance.status,
    ...Object.fromEntries(['mobile','desktop'].flatMap(strategy => {
      const device=audit.performance[strategy]
      return device ? [[strategy,{ status:device.status,source:'LIGHTHOUSE_LAB',measuredAt:device.measuredAt || null,
        scores: Object.fromEntries(['performance','accessibility','seo','bestPractices'].filter(key=>Number.isFinite(device.scores?.[key])).map(key=>[key,device.scores[key]])),
        metrics: (device.labMetrics || []).filter(metric=>Number.isFinite(metric.value)).map(({name,value,unit})=>({name,value,unit})),
        fieldData:(device.fieldData || []).map(record=>({scope:record.scope,source:record.source,url:publicPage(record.url),
          assessment:record.assessment,collectionStart:record.collectionStart || null,collectionEnd:record.collectionEnd || null,
          metrics:(record.metrics || []).map(({name,value,unit,percentile,rating})=>({name,value,unit,percentile,rating}))})) }]] : []
    })) }
  if (Buffer.byteLength(JSON.stringify(input)) > 131072) throw new AIError('AI_REPORT_TOO_LARGE', 'This audit is too large for AI analysis')
  return input
}
export function validateAISuggestions(value, input) {
  const result = suggestionsSchema.safeParse(value)
  if (!result.success) throw new AIError('AI_INVALID_RESPONSE', 'The AI provider returned an invalid response')
  if ([result.data.summary, ...result.data.recommendations.flatMap((item) =>
    [item.title, item.recommendedAction, item.expectedBenefit])].some((value) =>
    /<[^>]+>|\b\d+(?:\.\d+)?\s*%|\bguarantee(?:d|s)?\b/i.test(value))) {
    throw new AIError('AI_UNSUPPORTED_CLAIM', 'The AI response contained an unsupported claim')
  }
  const seen = new Set()
  const recommendations = result.data.recommendations.map((item) => {
    const finding = input.findings.find((source) => source.findingCode === item.findingCode)
    const contentFinding = item.category === 'CONTENT' && finding?.category === 'SEO' &&
      /TITLE|DESCRIPTION|HEADING/.test(finding.findingCode)
    if (!finding || item.affectedPage !== finding.affectedPage || (item.category !== finding.category && !contentFinding) || seen.has(item.findingCode)) {
      throw new AIError('AI_UNSUPPORTED_FINDING', 'The AI response referenced an unsupported finding')
    }
    seen.add(item.findingCode)
    return { ...item, priority: finding.priority, problem: finding.problem, evidence: finding.evidence }
  })
  return { summary: result.data.summary, recommendations }
}
