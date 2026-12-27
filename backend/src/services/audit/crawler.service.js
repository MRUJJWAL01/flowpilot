import robotsParser from 'robots-parser'
import { setTimeout as pause } from 'node:timers/promises'
import { AUDIT_LIMITS } from '../../constants/audit.js'
import { env } from '../../config/env.js'
import { logs } from '../../config/logger.js'
import { AuditError } from './auditErrors.js'
import { analyzeHtmlPageSafely } from './htmlAnalysis.service.js'
import { normalizeInternalUrl } from './url.service.js'
import { createCheckRecorder } from './checks.service.js'

const redirectStatuses = new Set([301, 302, 303, 307, 308])
function target(value) {
  let url
  try { url = new URL(value) } catch { throw new AuditError('INVALID_URL', 'The website URL is invalid') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port || url.href.length > 4096) {
    throw new AuditError('INVALID_URL', 'The website URL is not supported')
  }
  url.hash = ''
  return url
}
function failure(error) {
  if (error instanceof AuditError) return error
  if (['AbortError', 'TimeoutError'].includes(error?.name) || ['ETIMEDOUT', 'REQUEST_TIMEOUT'].includes(error?.code)) {
    return new AuditError('REQUEST_TIMEOUT', 'The website request timed out', true)
  }
  if (['ENOTFOUND', 'EAI_AGAIN', 'DNS_FAILURE'].includes(error?.code)) return new AuditError('DNS_FAILURE', 'The website address could not be resolved', true)
  if (['SSRF_BLOCKED', 'UNSAFE_URL', 'UNSAFE_REDIRECT'].includes(error?.code)) return new AuditError('UNSAFE_TARGET', 'The website target was rejected by network protection')
  return new AuditError('CONNECTION_FAILURE', 'The website connection could not be completed', true)
}
// request must be the application's SSRF-safe, bounded, single-hop HTTP adapter.
export async function crawlWebsite(websiteUrl, { request, signal, maxPages = Math.min(AUDIT_LIMITS.pages, env.audit.maxInternalPages + 1),
  concurrency = 2, timeoutMs = env.audit.requestTimeoutMs, politenessMs = 250, userAgent = 'FlowPilotBot/1.0' } = {}) {
  if (typeof request !== 'function') throw new TypeError('An SSRF-safe HTTP request adapter is required')
  const root = target(websiteUrl)
  const deadline = AbortSignal.timeout(120000)
  const runSignal = signal ? AbortSignal.any([signal, deadline]) : deadline
  const limit = Math.max(1, Math.min(AUDIT_LIMITS.pages, Math.floor(maxPages) || AUDIT_LIMITS.pages))
  const parallel = Math.max(1, Math.min(2, Math.floor(concurrency) || 1))
  let requestCount = 0
  const policies = new Map()
  const nextRequest = new Map()
  async function turn(url, delay = 0) {
    runSignal.throwIfAborted()
    const time = Math.max(Date.now(), nextRequest.get(url.origin) || 0)
    nextRequest.set(url.origin, time + Math.max(politenessMs, Math.ceil(delay * 1000)))
    if (time > Date.now()) await pause(time - Date.now(), undefined, { signal: runSignal })
  }
  async function hop(url, maxBytes) {
    if (++requestCount > 32) throw new AuditError('REQUEST_BUDGET', 'The bounded crawl request budget was reached')
    const requestSignal = AbortSignal.any([runSignal, AbortSignal.timeout(Math.min(timeoutMs, 60000))])
    let abort
    const cancelled = new Promise((_, reject) => {
      abort = () => reject(requestSignal.reason)
      requestSignal.addEventListener('abort', abort, { once: true })
    })
    try {
      requestSignal.throwIfAborted()
      const response = await Promise.race([request(url.href, { signal: requestSignal, timeoutMs,
        maxBytes, followRedirects: false, maxRedirects: 0, userAgent,
        headers: { 'User-Agent': userAgent, Accept: 'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9' } }), cancelled])
      if (response.url && target(response.url).href !== url.href || response.redirectCount > 0) {
        throw new AuditError('UNSUPPORTED_TRANSPORT', 'The audit transport must preserve individual redirect responses')
      }
      const body = Buffer.isBuffer(response.body) ? response.body : Buffer.from(response.body || '', 'utf8')
      if (body.length > maxBytes) throw new AuditError('RESPONSE_TOO_LARGE', 'The website response exceeds the audit size limit')
      return { ...response, body }
    } finally { requestSignal.removeEventListener('abort', abort) }
  }
  async function fetchUrl(value, { scope, checkRobots = false, maxBytes = AUDIT_LIMITS.htmlBytes } = {}) {
    let url = target(value)
    let redirects = 0
    for (;;) {
      if (scope && url.origin !== scope) throw new AuditError('EXTERNAL_REDIRECT', 'A crawl redirect leaves the website origin')
      let delay = 0
      if (checkRobots) {
        const policy = await robots(url)
        if (policy.parser.isAllowed(url.href, userAgent) !== true) throw new AuditError('ROBOTS_RESTRICTED', 'robots.txt does not allow this page to be crawled')
        delay = policy.parser.getCrawlDelay(userAgent) || 0
      }
      await turn(url, delay)
      const response = await hop(url, maxBytes)
      if (!redirectStatuses.has(response.statusCode)) return { ...response, url: url.href, redirectCount: redirects }
      if (redirects >= 5 || typeof response.headers?.location !== 'string') {
        throw new AuditError('REDIRECT_LIMIT', 'The website returned an invalid or excessive redirect chain')
      }
      const next = target(new URL(response.headers.location, url).href)
      if (url.protocol === 'https:' && next.protocol !== 'https:') throw new AuditError('UNSAFE_REDIRECT', 'An HTTPS page redirected to an insecure connection')
      url = next
      redirects++
    }
  }
  async function robots(url) {
    if (!policies.has(url.origin)) policies.set(url.origin, (async () => {
      const robotsUrl = new URL('/robots.txt', url).href
      const response = await fetchUrl(robotsUrl, { maxBytes: 524288 })
      if ([404, 410].includes(response.statusCode)) return { available: false,
        parser: robotsParser(robotsUrl, 'User-agent: *\nAllow: /'), evidence: 'HTTP ' + response.statusCode }
      if ([401, 403].includes(response.statusCode)) throw new AuditError('CRAWLER_BLOCKED', 'The website restricts access to crawler configuration')
      if (response.statusCode !== 200) throw new AuditError('ROBOTS_UNAVAILABLE', 'Crawler configuration could not be checked', true)
      const text = response.body.toString('utf8')
      const html = /text\/html/i.test(response.headers?.['content-type'] || '') || /<(?:!doctype\s+html|html|head|body)\b/i.test(text)
      if (html) logs.info('Parsing applicable robots rules from an HTML fallback response')
      return { available: !html, parser: robotsParser(robotsUrl, text),
        evidence: html ? 'HTTP 200 returned HTML instead of a robots.txt file' : 'HTTP 200' }
    })())
    return policies.get(url.origin)
  }
  const pages = []
  try {
    const homepage = await fetchUrl(root.href, { checkRobots: true })
    if (homepage.statusCode < 200 || homepage.statusCode >= 300) throw new AuditError(
      [401, 403, 429].includes(homepage.statusCode) ? 'CRAWLER_BLOCKED' : 'WEBSITE_UNAVAILABLE',
      'The homepage could not be accessed successfully', homepage.statusCode >= 500)
    const first = await analyzeHtmlPageSafely(homepage, { signal: runSignal })
    pages.push(first)
    const origin = new URL(homepage.url).origin
    const seen = new Set([root.href, homepage.url])
    const finalUrls = new Set([homepage.url])
    const queue = [...first.links]
    let attempts = 1
    while (queue.length && attempts < limit && !runSignal.aborted) {
      const selected = []
      while (queue.length && selected.length < parallel && attempts + selected.length < limit) {
        const url = normalizeInternalUrl(queue.shift(), homepage.url, origin)
        if (!url || seen.has(url)) continue
        seen.add(url); selected.push(url)
      }
      if (!selected.length) break
      attempts += selected.length
      const next = await Promise.all(selected.map(async (url) => {
        try {
          const response = await fetchUrl(url, { scope: origin, checkRobots: true })
          if (response.statusCode < 200 || response.statusCode >= 300) {
            const result = createCheckRecorder(url)
            const broken = [404, 410].includes(response.statusCode)
            result.record('BROKEN_INTERNAL_LINK', 'SEO', broken ? false : null, 'Internal page availability',
              'HTTP ' + response.statusCode, 'Review this internal link and its destination.', 'MEDIUM')
            return { url, success: false, metrics: { httpStatus: response.statusCode, https: url.startsWith('https:') },
              checks: result.checks, issues: result.issues, links: [], failureCode: 'PAGE_UNAVAILABLE', errorMessage: 'The internal page was unavailable' }
          }
          return await analyzeHtmlPageSafely(response, { signal: runSignal })
        } catch (error) {
          const problem = failure(error)
          return { url, success: false, checks: [], issues: [], links: [], failureCode: problem.code, errorMessage: problem.message }
        }
      }))
      for (const page of next) {
        if (finalUrls.has(page.url)) continue
        finalUrls.add(page.url)
        pages.push(page)
        queue.push(...page.links)
      }
    }
    const policy = await robots(new URL(homepage.url))
    let sitemap
    try {
      const response = await fetchUrl(new URL('/sitemap.xml', homepage.url).href, { scope: origin, checkRobots: true })
      const xml = response.body.toString('utf8').replace(/^\uFEFF/, '').trim()
      sitemap = { available: response.statusCode === 200 && !/<!DOCTYPE|<!ENTITY/i.test(xml) && /^(?:<\?xml[^>]*>\s*)?<(?:\w+:)?(urlset|sitemapindex)\b[^>]*>[\s\S]*<\/(?:\w+:)?\1>\s*$/i.test(xml),
        evidence: 'HTTP ' + response.statusCode }
    } catch { sitemap = { evidence: 'Not measurable under the current crawler restrictions or request limits' } }
    logs.info({ pages: pages.length, successful: pages.filter((page) => page.success).length }, 'Website crawl completed')
    return { websiteUrl: homepage.url, pages, robots: { available: policy.available, evidence: policy.evidence }, sitemap }
  } catch (error) {
    const problem = failure(error)
    logs.error({ code: problem.code }, 'Website crawl failed')
    throw problem
  }
}
