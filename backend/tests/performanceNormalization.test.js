import { describe, expect, it } from 'vitest'
import { normalizePageSpeed, normalizeCrux, vitalRating, vitalAssessment } from '../src/services/performance/normalizePerformance.js'
import { pageSpeedFixture, cruxFixture } from './fixtures/performance.js'

describe('Google lab and field data normalization', () => {
  it('keeps zero scores, real metric units and timestamps, omitting missing values and arbitrary details', () => {
    const result = normalizePageSpeed(pageSpeedFixture(), 'https://example.com/')
    expect(result.scores).toEqual({ performance: 74, accessibility: 95, seo: 0 })
    expect(result.labMetrics.find(metric => metric.name === 'LCP')).toEqual({ name: 'LCP', value: 2700, unit: 'ms' })
    expect(result.labMetrics.some(metric => metric.name === 'INP' || metric.name === 'TTFB')).toBe(false)
    expect(result.measuredAt.toISOString()).toBe('2026-12-27T04:59:00.000Z')
    expect(result.opportunities).toHaveLength(1)
    expect(result.opportunities[0]).toMatchObject({ id: 'unused-javascript', savingsMs: 120, savingsBytes: 92160 })
    expect(JSON.stringify(result)).not.toContain('do-not-persist-raw-details')
    expect(result.fieldData[0]).toMatchObject({ scope: 'PAGE', source: 'PAGESPEED_CRUX', assessment: 'PASSED' })
    expect(result.fieldData[0].metrics.find(metric => metric.name === 'CLS').value).toBe(0.09)
    expect(result.fieldData[1]).toMatchObject({ scope: 'ORIGIN', assessment: 'FAILED' })
  })
  it.each([['LCP', 2500, 'GOOD'], ['LCP', 4000, 'NEEDS_IMPROVEMENT'], ['LCP', 4001, 'POOR'],
    ['INP', 200, 'GOOD'], ['INP', 500, 'NEEDS_IMPROVEMENT'], ['INP', 501, 'POOR'],
    ['CLS', 0.1, 'GOOD'], ['CLS', 0.25, 'NEEDS_IMPROVEMENT'], ['CLS', 0.251, 'POOR']])('classifies %s p75 %s as %s', (name,value,rating) => {
      expect(vitalRating(name,value)).toBe(rating)
    })
  it('uses the official missing-INP assessment exception while requiring LCP and CLS', () => {
    expect(vitalAssessment([{ name: 'LCP', rating: 'GOOD' }, { name: 'CLS', rating: 'GOOD' }])).toBe('PASSED')
    expect(vitalAssessment([{ name: 'LCP', rating: 'GOOD' }, { name: 'INP', rating: 'GOOD' }])).toBe('INSUFFICIENT_DATA')
  })
  it('does not turn missing Lighthouse or CrUX metrics into successes or invented measurement times', () => {
    const result = normalizePageSpeed({}, 'https://example.com/')
    expect(result).toMatchObject({ status: 'UNAVAILABLE', scores: {}, labMetrics: [], fieldData: [] })
    expect(result.measuredAt).toBeUndefined()
  })
  it('does not mislabel an origin fallback as page-level data or duplicate the origin scope', () => {
    const fixture = pageSpeedFixture(); fixture.loadingExperience.origin_fallback = true
    expect(normalizePageSpeed(fixture, 'https://example.com/').fieldData).toHaveLength(1)
    expect(normalizePageSpeed(fixture, 'https://example.com/').fieldData[0].scope).toBe('ORIGIN')
  })
  it('normalizes direct CrUX decimals, p75 and the actual collection window', () => {
    const result = normalizeCrux(cruxFixture(), { url: 'https://example.com/', scope: 'PAGE', strategy: 'mobile' })
    expect(result).toMatchObject({ status: 'AVAILABLE', source: 'CRUX_API', assessment: 'PASSED' })
    expect(result.metrics.find(metric => metric.name === 'CLS')).toMatchObject({ value: 0.1, unit: 'unitless', percentile: 75 })
    expect(result.collectionEnd.toISOString()).toBe('2026-12-25T00:00:00.000Z')
  })
  it('rejects mismatched form factors, origins and page URLs', () => {
    const input = { url: 'https://example.com/', scope: 'PAGE', strategy: 'mobile' }
    expect(() => normalizeCrux(cruxFixture('PAGE', 'DESKTOP'), input)).toThrow()
    const fixture = cruxFixture(); fixture.record.key.url = 'https://example.com/another-page'
    expect(() => normalizeCrux(fixture, input)).toThrow()
    fixture.record.key.url = 'https://other.example/'
    expect(() => normalizeCrux(fixture, input)).toThrow()
  })
  it('keeps unavailable fields unmeasured, rejects invalid numeric inputs and runtime errors', () => {
    const fixture = pageSpeedFixture(); fixture.lighthouseResult.categories.performance.score = NaN
    fixture.lighthouseResult.audits['largest-contentful-paint'].numericValue = null
    delete fixture.loadingExperience.metrics.INTERACTION_TO_NEXT_PAINT
    const result = normalizePageSpeed(fixture, 'https://example.com/')
    expect(result.scores.performance).toBeUndefined()
    expect(result.labMetrics.some(metric => metric.name === 'LCP')).toBe(false)
    expect(result.fieldData[0]).toMatchObject({ status: 'PARTIAL', assessment: 'PASSED' })
    fixture.lighthouseResult.runtimeError = { code: 'ERRORED_DOCUMENT_REQUEST' }
    expect(normalizePageSpeed(fixture,'https://example.com/')).toMatchObject({ status: 'UNAVAILABLE', scores: {}, labMetrics: [] })
  })
})
