import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyzeHtmlPageSafely } from '../src/services/audit/htmlAnalysis.service.js'

const body = readFileSync(new URL('./fixtures/audit-good.html', import.meta.url))
const page = { url: 'https://audit.example/', statusCode: 200, body, headers: { 'content-type': 'text/html' } }
describe('isolated untrusted HTML analysis', () => {
  it('preserves measured findings while returning no crawled HTML', async () => {
    const result = await analyzeHtmlPageSafely(page)
    expect(result.metrics).toMatchObject({ titleLength: 47, h1Count: 1, schemaMarkupCount: 1 })
    expect(result.checks.find(check => check.code === 'TITLE_PRESENT').status).toBe('PASSED')
    expect(result).not.toHaveProperty('body')
  })
  it('preserves safe validation failures from the parser worker', async () => {
    await expect(analyzeHtmlPageSafely({ ...page, headers: { 'content-type': 'application/json' } }))
      .rejects.toMatchObject({ code: 'UNSUPPORTED_CONTENT', retryable: false })
  })
  it('terminates at the deadline and allows a later page to be analyzed', async () => {
    await expect(analyzeHtmlPageSafely(page, { timeoutMs: 1 }))
      .rejects.toMatchObject({ code: 'HTML_ANALYSIS_LIMIT', retryable: false })
    expect((await analyzeHtmlPageSafely(page)).success).toBe(true)
  })
  it('aborts in-flight analysis without consuming the entire execution lease', async () => {
    const controller = new AbortController()
    const running = analyzeHtmlPageSafely(page, { signal: controller.signal })
    controller.abort()
    await expect(running).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT', retryable: true })
    await expect(analyzeHtmlPageSafely(page, { signal: controller.signal })).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' })
  })
  it('keeps the event loop responsive to a deeply nested public document', async () => {
    const nested = Buffer.from('<html><body>' + '<div>'.repeat(30000) + 'text' + '</div>'.repeat(30000) + '</body></html>')
    let ticks = 0
    const timer = setInterval(() => { ticks++ }, 10)
    try {
      await expect(analyzeHtmlPageSafely({ ...page, body: nested }, { timeoutMs: 1500 }))
        .rejects.toMatchObject({ retryable: false })
      expect(ticks).toBeGreaterThan(0)
    } finally { clearInterval(timer) }
  })
})
