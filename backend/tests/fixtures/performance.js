export function pageSpeedFixture() {
  return { analysisUTCTimestamp: '2026-12-27T05:00:00Z', id: 'https://example.com/', lighthouseResult: {
    requestedUrl: 'https://example.com/', finalUrl: 'https://example.com/', fetchTime: '2026-12-27T04:59:00Z', lighthouseVersion: '13.0.0',
    categories: { performance: { score: 0.74, auditRefs: [{ id: 'unused-javascript' }] }, accessibility: { score: 0.95 },
      'best-practices': { score: null }, seo: { score: 0 } },
    audits: { 'largest-contentful-paint': { numericValue: 2700, numericUnit: 'millisecond', scoreDisplayMode: 'numeric' },
      'cumulative-layout-shift': { numericValue: 0.04, numericUnit: 'unitless' },
      'first-contentful-paint': { numericValue: 1300, numericUnit: 'millisecond' },
      'speed-index': { numericValue: 2100, numericUnit: 'millisecond' },
      'total-blocking-time': { numericValue: 110, numericUnit: 'millisecond' },
      'unused-javascript': { title: 'Reduce unused JavaScript', description: 'Load code when needed.', score: 0,
        scoreDisplayMode: 'metricSavings', displayValue: 'Potential savings of 90 KiB', details: { overallSavingsMs: 120, overallSavingsBytes: 92160, items: [{ secret: 'do-not-persist-raw-details' }] } },
      'manual-check': { title: 'Manual review', score: null, scoreDisplayMode: 'manual' } },
    }, loadingExperience: { id: 'https://example.com/', origin_fallback: false, metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2400 }, INTERACTION_TO_NEXT_PAINT: { percentile: 180 }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 9 } } },
    originLoadingExperience: { id: 'https://example.com/', metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 3500 }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 14 } } } }
}
export function cruxFixture(scope = 'PAGE', formFactor = 'PHONE') {
  return { record: { key: { [scope === 'PAGE' ? 'url' : 'origin']: 'https://example.com/', formFactor },
    metrics: { largest_contentful_paint: { percentiles: { p75: 2500 } }, interaction_to_next_paint: { percentiles: { p75: 200 } },
      cumulative_layout_shift: { percentiles: { p75: '0.10' } } },
    collectionPeriod: { firstDate: { year: 2026, month: 11, day: 28 }, lastDate: { year: 2026, month: 12, day: 25 } } } }
}
