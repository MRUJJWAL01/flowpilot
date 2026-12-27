import { loadBuffer } from 'cheerio'
import { AUDIT_LIMITS } from '../../constants/audit.js'
import { logs } from '../../config/logger.js'
import { AuditError } from './auditErrors.js'
import { createCheckRecorder, cleanText } from './checks.service.js'
import { analyzeSeo } from './seo.service.js'
import { analyzeAccessibility } from './accessibility.service.js'
import { analyzePerformance } from './performance.service.js'
import { normalizeInternalUrl } from './url.service.js'

function schemaContext(value) {
  if (Array.isArray(value)) return value.some(schemaContext)
  if (typeof value !== 'string') return false
  try { const hostname = new URL(value).hostname; return hostname === 'schema.org' || hostname.endsWith('.schema.org') } catch { return false }
}
export function analyzeHtmlPage(page) {
  const body = Buffer.isBuffer(page.body) ? page.body : Buffer.from(page.body || '', 'utf8')
  if (!body.length || body.length > AUDIT_LIMITS.htmlBytes) {
    logs.error({ code: 'INVALID_HTML_SIZE' }, 'HTML analysis rejected')
    throw new AuditError('INVALID_HTML_SIZE', 'The HTML response is empty or exceeds the audit size limit')
  }
  const contentType = (page.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (contentType && !['text/html', 'application/xhtml+xml'].includes(contentType)) {
    throw new AuditError('UNSUPPORTED_CONTENT', 'The website did not return supported HTML content')
  }
  if (!contentType && !/<(?:!doctype\s+html|html|head|body|title)(?:\s|>)/i.test(body.toString('utf8', 0, 2048))) {
    throw new AuditError('UNSUPPORTED_CONTENT', 'The website response could not be identified as HTML')
  }
  const $ = loadBuffer(body)
  const result = createCheckRecorder(page.url)
  const metrics = { https: new URL(page.url).protocol === 'https:', htmlBytes: body.length,
    scriptCount: $('script').length,
    stylesheetCount: $('link').filter((_, node) => ($(node).attr('rel') || '').toLowerCase().split(/\s+/).includes('stylesheet')).length,
    imageCount: $('img').length }
  for (const key of ['responseTimeMs', 'downloadedBytes', 'redirectCount']) {
    if (Number.isFinite(page[key]) && page[key] >= 0) metrics[key] = Math.round(page[key])
  }
  if (Number.isInteger(page.statusCode)) metrics.httpStatus = page.statusCode
  analyzeSeo($, metrics, result.record, page)
  analyzeAccessibility($, metrics, result.record)
  analyzePerformance(metrics, page.headers, result.record)
  metrics.viewport = cleanText($('meta').filter((_, node) => ($(node).attr('name') || '').toLowerCase() === 'viewport').first().attr('content'), 1000)
  const scripts = $('script').filter((_, node) => ($(node).attr('type') || '').split(';')[0].trim().toLowerCase() === 'application/ld+json')
  metrics.jsonLdCount = scripts.length
  metrics.invalidJsonLdCount = 0
  metrics.schemaMarkupCount = $('[itemscope][itemtype]').filter((_, node) =>
    ($(node).attr('itemtype') || '').split(/\s+/).some(schemaContext)).length +
    $('[vocab]').filter((_, node) => schemaContext($(node).attr('vocab'))).length
  scripts.each((_, node) => {
    try {
      const value = JSON.parse($(node).text())
      const records = Array.isArray(value) ? value : [value]
      if (!records.length || records.some((record) => !record || typeof record !== 'object' || Array.isArray(record))) {
        metrics.invalidJsonLdCount++
      } else if (records.some((record) => schemaContext(record['@context']))) metrics.schemaMarkupCount++
    } catch { metrics.invalidJsonLdCount++ }
  })
  result.record('HTTPS', 'BEST_PRACTICES', metrics.https, 'HTTPS connection', new URL(page.url).protocol,
    'Serve public pages through HTTPS.', 'HIGH')
  result.record('VIEWPORT', 'BEST_PRACTICES', Boolean(metrics.viewport), 'Viewport declaration',
    metrics.viewport || 'No viewport meta tag', 'Declare a suitable responsive viewport.', 'LOW')
  result.record('JSON_LD_SYNTAX', 'BEST_PRACTICES', scripts.length ? metrics.invalidJsonLdCount === 0 : null,
    'JSON-LD syntax', metrics.invalidJsonLdCount + ' invalid blocks across ' + scripts.length + ' declarations',
    'Correct invalid JSON-LD syntax and verify the intended schema types.', 'LOW')
  const content = $('body').clone()
  content.find('script,style,noscript,template').remove()
  const words = cleanText(content.text(), 100000).split(/\s+/).filter(Boolean).length
  result.record('CONTENT_TEXT', 'SEO', words > 0, 'Detectable page text', words + ' words in parsed body text',
    'Provide meaningful public text content; JavaScript-rendered content is not measured.', 'LOW')
  const emptyAlt = $('img[alt]').filter((_, node) => !cleanText($(node).attr('alt'))).length
  result.record('EMPTY_IMAGE_ALT_REVIEW', 'ACCESSIBILITY', null, 'Empty alternative text review',
    emptyAlt + ' images have empty alt attributes; decorative intent requires manual review.', 'Review whether empty alt attributes correctly identify decorative images.', 'LOW')
  const unnamedButtons = $('button').filter((_, node) => !cleanText($(node).text()) && !cleanText($(node).attr('aria-label')) &&
    !cleanText($(node).attr('title')) && !cleanText($(node).attr('aria-labelledby')) && !$(node).find('img[alt]').toArray().some((image) => cleanText($(image).attr('alt')))).length
  result.record('BUTTON_NAME', 'ACCESSIBILITY', unnamedButtons === 0, 'Detectable button names', unnamedButtons + ' buttons lack a detectable name',
    'Give buttons meaningful text or an accessible name.')
  result.record('SCHEMA_MARKUP', 'BEST_PRACTICES', metrics.schemaMarkupCount > 0, 'Structured data presence', metrics.schemaMarkupCount + ' schema declarations',
    'Consider appropriate structured data when it represents actual page content.', 'LOW')
  let base = page.url
  try {
    const candidate = new URL($('base[href]').first().attr('href'), page.url)
    if (['http:', 'https:'].includes(candidate.protocol)) base = candidate.href
  } catch { /* Without a valid base declaration, links resolve against the response URL. */ }
  const links = new Set()
  const external = new Set()
  $('a[href]').each((_, node) => {
    const element = $(node)
    const href = element.attr('href')
    try {
      const candidate = new URL(href, base)
      if (['http:', 'https:'].includes(candidate.protocol) && candidate.origin !== new URL(page.url).origin) external.add(candidate.href)
    } catch { /* Unsupported links are excluded from discovery. */ }
    if ((element.attr('rel') || '').toLowerCase().split(/\s+/).includes('nofollow')) return
    const normalized = normalizeInternalUrl(href, base, new URL(page.url).origin)
    if (normalized && links.size < AUDIT_LIMITS.links) links.add(normalized)
  })
  metrics.internalLinkCount = links.size
  metrics.externalLinkCount = external.size
  logs.info({ checks: result.checks.length, issues: result.issues.length }, 'HTML audit analysis completed')
  return { url: page.url, success: page.statusCode >= 200 && page.statusCode < 300,
    metrics, checks: result.checks, issues: result.issues, links: [...links] }
}
