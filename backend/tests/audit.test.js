import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { analyzeHtmlPage } from '../src/services/audit/html.service.js'
import { calculateAuditScores } from '../src/services/audit/scoring.service.js'
import { buildAuditReport, serializeAuditReport } from '../src/services/audit/report.service.js'
import { normalizeInternalUrl } from '../src/services/audit/url.service.js'
import { executeWebsiteAudit } from '../src/services/audit/engine.service.js'

const good = readFileSync(new URL('./fixtures/audit-good.html', import.meta.url))
const bad = readFileSync(new URL('./fixtures/audit-bad.html', import.meta.url))
const response = (body = good, change = {}) => ({ body, statusCode: 200, responseTimeMs: 80,
  downloadedBytes: Buffer.byteLength(body), redirectCount: 0, headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' }, ...change })
const analyze = (body = good, change = {}) => analyzeHtmlPage({ url: 'https://audit.example/', ...response(body, change) })
const check = (page, code) => page.checks.find((item) => item.code === code)
function transport(routes = {}) {
  return vi.fn(async (url) => {
    if (url in routes) {
      const value = routes[url]
      if (value instanceof Error) throw value
      return value
    }
    const parsed = new URL(url)
    if (parsed.pathname === '/robots.txt') return response('User-agent: *\nAllow: /', { headers: { 'content-type': 'text/plain' } })
    if (parsed.pathname === '/sitemap.xml') return response('<?xml version="1.0"?><urlset></urlset>', { headers: { 'content-type': 'application/xml' } })
    return response(good)
  })
}

describe('HTML audit analysis and bounded crawling', () => {
  it('extracts real HTML metrics and valid SEO, accessibility and schema declarations', () => {
    const page = analyze()
    expect(page.metrics).toMatchObject({ titleLength: 47, h1Count: 1, imageCount: 1, missingAltCount: 0,
      unlabeledControlCount: 0, schemaMarkupCount: 1, jsonLdCount: 1, invalidJsonLdCount: 0, https: true })
    for (const code of ['TITLE_PRESENT', 'DESCRIPTION_PRESENT', 'H1_PRESENT', 'IMAGE_ALT', 'CONTROL_LABEL', 'JSON_LD_SYNTAX']) {
      expect(check(page, code).status).toBe('PASSED')
    }
    expect(page).not.toHaveProperty('body')
    expect(page).not.toHaveProperty('html')
  })
  it('detects missing metadata, heading jumps, alt attributes, unnamed links and unlabelled controls', () => {
    const page = analyze(bad)
    expect(page.metrics).toMatchObject({ headingIssues: 1, h1Count: 2, missingAltCount: 1, emptyLinkCount: 1, unlabeledControlCount: 1 })
    for (const code of ['DESCRIPTION_PRESENT', 'H1_COUNT', 'HEADING_STRUCTURE', 'IMAGE_ALT', 'LINK_NAME', 'CONTROL_LABEL', 'INDEX_DIRECTIVE']) {
      expect(check(page, code).status).toBe('FAILED')
    }
    expect(page.issues.every((issue) => issue.code && issue.category && issue.severity && issue.recommendation)).toBe(true)
  })
  it('reports malformed JSON-LD without crashing and treats missing HTTP measurements as unmeasured', () => {
    const page = analyze(bad, { headers: undefined, responseTimeMs: undefined, redirectCount: undefined })
    expect(page.metrics.invalidJsonLdCount).toBe(1)
    expect(check(page, 'JSON_LD_SYNTAX').status).toBe('FAILED')
    expect(check(page, 'HTTP_RESPONSE_TIME').status).toBe('UNMEASURED')
    expect(check(page, 'HTML_COMPRESSION').status).toBe('UNMEASURED')
    expect(page.metrics.canonicalUrl).toBe('')
  })
  it('normalizes internal links and excludes assets, credentials, actions, fragments and outside origins', () => {
    expect(analyze(bad).links).toEqual(['https://audit.example/empty', 'https://audit.example/one'])
    expect(normalizeInternalUrl('../page#section', 'https://audit.example/a/b')).toBe('https://audit.example/page')
    for (const value of ['//outside.example/', 'javascript:alert(1)', '/photo.jpg', '/logout', '#only', 'https://u:p@audit.example/', '/page?token=secret']) {
      expect(normalizeInternalUrl(value, 'https://audit.example/')).toBeNull()
    }
  })
  it('uses deterministic bounded scores without crediting unavailable measurements', () => {
    const pages = [{ checks: [
      { category: 'SEO', status: 'PASSED' }, { category: 'SEO', status: 'FAILED' },
      { category: 'SEO', status: 'UNMEASURED' }, { category: 'PERFORMANCE', status: 'PASSED' },
    ] }]
    const result = calculateAuditScores(pages)
    expect(result).toMatchObject({ overallScore: 48, categoryScores: { seo: 50, performance: 100, accessibility: 0, bestPractices: 0 },
      coverage: { measured: 3, unmeasured: 1, total: 4 } })
    expect(calculateAuditScores(pages)).toEqual(result)
  })
  it('finds cross-page duplicates, creates typed report data and does not mutate earlier analyses', () => {
    const first = analyze()
    const second = analyzeHtmlPage({ url: 'https://audit.example/about', ...response() })
    const length = first.checks.length
    const report = buildAuditReport({ websiteUrl: first.url, pages: [first, second],
      robots: { available: true }, sitemap: { available: false } })
    expect(report.issues.filter((issue) => issue.code === 'TITLE_UNIQUE')).toHaveLength(2)
    expect(first.checks).toHaveLength(length)
    expect(report.report).toMatchObject({ totalPages: 2, successfulPages: 2, failedPages: 0 })
    const publicReport = serializeAuditReport({ ...report, _id: 'a'.repeat(24), websiteId: 'b'.repeat(24),
      status: 'COMPLETED', executionToken: 'private-execution-token' })
    expect(JSON.stringify(publicReport)).not.toContain('private-execution-token')
    expect(publicReport.issuesByCategory.SEO.length).toBeGreaterThan(0)
    expect(publicReport.unmeasuredChecks.every((check) => check.code === 'EMPTY_IMAGE_ALT_REVIEW')).toBe(true)
    expect(publicReport.unmeasuredChecks).toHaveLength(2)
  })
  it('fails unsupported content and refuses a successful report for an unaudited homepage', () => {
    expect(() => analyze(Buffer.from('not html'), { headers: { 'content-type': 'application/json' } })).toThrow('supported HTML')
    expect(() => buildAuditReport({ websiteUrl: 'https://audit.example/', pages: [{ success: false }] })).toThrow('homepage')
  })
  it('respects robots exclusion before fetching the homepage', async () => {
    const request = transport({ 'https://audit.example/robots.txt': response('User-agent: *\nDisallow: /', { headers: { 'content-type': 'text/plain' } }) })
    await expect(executeWebsiteAudit('https://audit.example/', { request, politenessMs: 0 })).rejects.toMatchObject({ code: 'ROBOTS_RESTRICTED' })
    expect(request.mock.calls.map(([url]) => url)).toEqual(['https://audit.example/robots.txt'])
  })
  it('checks new-origin robots before following a homepage redirect, then restricts internal crawling', async () => {
    const request = transport({
      'http://audit.example/': response('', { statusCode: 301, headers: { location: 'https://audit.example/' } }),
      'https://audit.example/about': response('', { statusCode: 302, headers: { location: 'https://outside.example/' } }),
    })
    const report = await executeWebsiteAudit('http://audit.example/', { request, politenessMs: 0 })
    const urls = request.mock.calls.map(([url]) => url)
    expect(urls.indexOf('https://audit.example/robots.txt')).toBeLessThan(urls.indexOf('https://audit.example/'))
    expect(urls.some((url) => url.startsWith('https://outside.example/'))).toBe(false)
    expect(report.crawledPages[0].metrics.redirectCount).toBe(1)
    expect(report.report.failedPages).toBe(1)
  })
  it('caps crawling at six pages, deduplicates fragments and retains individual broken-page failures', async () => {
    const html = good.toString().replace('</body>', Array.from({ length: 15 }, (_, i) => '<a href="/page' + i + '#fragment">Page</a>').join('') + '</body>')
    const request = transport({ 'https://audit.example/': response(html),
      'https://audit.example/page0': response('missing', { statusCode: 404, headers: { 'content-type': 'text/plain' } }) })
    const report = await executeWebsiteAudit('https://audit.example/', { request, politenessMs: 0, maxPages: 50, concurrency: 100 })
    expect(report.report.totalPages).toBe(6)
    expect(report.report.failedPages).toBe(1)
    expect(report.issues.some((issue) => issue.code === 'BROKEN_INTERNAL_LINK')).toBe(true)
    expect(new Set(request.mock.calls.map(([url]) => url)).size).toBe(request.mock.calls.length)
  })
  it('fails closed when robots is unavailable and classifies DNS failure without leaking error details', async () => {
    const request = transport({ 'https://audit.example/robots.txt': response('unavailable', { statusCode: 503 }) })
    await expect(executeWebsiteAudit('https://audit.example/', { request, politenessMs: 0 })).rejects.toMatchObject({ code: 'ROBOTS_UNAVAILABLE', retryable: true })
    const failing = transport({ 'https://audit.example/robots.txt': Object.assign(new Error('private-dns-detail'), { code: 'ENOTFOUND' }) })
    await expect(executeWebsiteAudit('https://audit.example/', { request: failing, politenessMs: 0 })).rejects.toMatchObject({ code: 'DNS_FAILURE', message: 'The website address could not be resolved' })
  })
  it('audits a public SPA with an HTML robots fallback and reports the missing robots file', async () => {
    const request = transport({ 'https://audit.example/robots.txt': response('<!doctype html><html><body><div id="root"></div></body></html>') })
    const result = await executeWebsiteAudit('https://audit.example/', { request, politenessMs: 0, maxPages: 1 })
    expect(result.report.successfulPages).toBe(1)
    const robots = result.crawledPages[0].checks.find(item => item.code === 'ROBOTS_AVAILABLE')
    expect(robots.status).toBe('FAILED')
    expect(robots.evidence).toContain('HTML instead of a robots.txt file')
  })
  it('enforces parseable robots denial even when the body also contains invalid HTML lines', async () => {
    const request = transport({ 'https://audit.example/robots.txt': response('<html>\nUser-agent: *\nDisallow: /\n</html>') })
    await expect(executeWebsiteAudit('https://audit.example/', { request, politenessMs: 0 })).rejects.toMatchObject({ code: 'ROBOTS_RESTRICTED' })
    expect(request).toHaveBeenCalledOnce()
  })
  it.each([401, 403])('keeps explicit HTML crawler challenges blocked with HTTP %s', async statusCode => {
    const request = transport({ 'https://audit.example/robots.txt': response('<html><body>Access restricted</body></html>', { statusCode }) })
    await expect(executeWebsiteAudit('https://audit.example/', { request, politenessMs: 0 })).rejects.toMatchObject({ code: 'CRAWLER_BLOCKED' })
    expect(request).toHaveBeenCalledOnce()
  })
  it('requires the safe transport adapter instead of silently falling back to unrestricted HTTP', async () => {
    await expect(executeWebsiteAudit('https://audit.example/')).rejects.toThrow('SSRF-safe HTTP request adapter')
  })
  it('does not score an incomplete crawl as perfect and keeps empty-alt review unmeasured', () => {
    const page = analyzeHtmlPage({ url: 'https://audit.example/', statusCode: 200, headers: { 'content-type': 'text/html' }, body: good })
    const report = buildAuditReport({ websiteUrl: page.url, pages: [page, { url: page.url + 'unavailable', success: false, checks: [], issues: [] }], robots: { available: true }, sitemap: { available: true } })
    expect(report.overallScore).toBeLessThan(100)
    expect(report.issues.some((issue) => issue.code === 'CRAWL_COVERAGE')).toBe(true)
    expect(report.crawledPages[0].checks.find((check) => check.code === 'EMPTY_IMAGE_ALT_REVIEW').status).toBe('UNMEASURED')
  })

})
