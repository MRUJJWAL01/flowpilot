import { logs } from '../../config/logger.js'
import { normalizeWebsiteUrl } from '../websites/safeHttp.service.js'
import { PerformanceError } from './performanceErrors.js'

const numeric = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const decimal = (value) => numeric(value) ? value : typeof value === 'string' && /^(?:\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : undefined
const text = (value, limit) => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, limit) : ''
const date = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value) : undefined
const category = { performance: 'PERFORMANCE', accessibility: 'ACCESSIBILITY', 'best-practices': 'BEST_PRACTICES', seo: 'SEO' }
const lab = { LCP: ['largest-contentful-paint', 'ms'], CLS: ['cumulative-layout-shift', 'unitless'],
  FCP: ['first-contentful-paint', 'ms'], SPEED_INDEX: ['speed-index', 'ms'], TBT: ['total-blocking-time', 'ms'], TTFB: ['server-response-time', 'ms'] }
const field = { LCP: ['LARGEST_CONTENTFUL_PAINT_MS', 'largest_contentful_paint', 'ms'],
  INP: ['INTERACTION_TO_NEXT_PAINT', 'interaction_to_next_paint', 'ms'], CLS: ['CUMULATIVE_LAYOUT_SHIFT_SCORE', 'cumulative_layout_shift', 'unitless'] }
export function vitalRating(name, value) {
  if (!numeric(value) || !field[name]) return undefined
  const [good, poor] = { LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25] }[name]
  return value <= good ? 'GOOD' : value <= poor ? 'NEEDS_IMPROVEMENT' : 'POOR'
}
export function vitalAssessment(metrics) {
  const names = new Map(metrics.map(metric => [metric.name, metric]))
  if (!names.has('LCP') || !names.has('CLS')) return 'INSUFFICIENT_DATA'
  // PSI permits assessment without INP when LCP and CLS have sufficient field data.
  return [...names.values()].every(metric => metric.rating === 'GOOD') ? 'PASSED' : 'FAILED'
}
function fieldRecord(metrics, metadata) {
  return { ...metadata, metrics, status: metrics.length === 3 ? 'AVAILABLE' : metrics.length ? 'PARTIAL' : 'INSUFFICIENT_DATA',
    assessment: vitalAssessment(metrics) }
}
function psiField(value, scope, requestedUrl, fetchedAt) {
  const metrics = Object.entries(field).flatMap(([name, [psiName, , unit]]) => {
    const raw = value?.metrics?.[psiName]?.percentile
    if (!numeric(raw)) return []
    const measurement = name === 'CLS' ? raw / 100 : raw
    return [{ name, value: measurement, unit, percentile: 75, rating: vitalRating(name, measurement) }]
  })
  let url
  try { url = normalizeWebsiteUrl(value?.id || (scope === 'ORIGIN' ? new URL(requestedUrl).origin : requestedUrl)) }
  catch { return null }
  return fieldRecord(metrics, { source: 'PAGESPEED_CRUX', scope, url, fetchedAt })
}
export function normalizePageSpeed(data, requestedUrl, fetchedAt = new Date()) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    logs.error('Invalid PageSpeed response shape')
    throw new PerformanceError('PAGESPEED_INVALID_RESPONSE', 'PageSpeed returned an invalid response.')
  }
  const lighthouse = data.lighthouseResult
  const available = lighthouse && typeof lighthouse === 'object' && !lighthouse.runtimeError
  const scores = {}
  for (const [key, publicName] of [['performance', 'performance'], ['accessibility', 'accessibility'], ['best-practices', 'bestPractices'], ['seo', 'seo']]) {
    const score = lighthouse?.categories?.[key]?.score
    if (numeric(score) && score <= 1 && available) scores[publicName] = Math.round(score * 100)
  }
  const audits = available && lighthouse.audits && typeof lighthouse.audits === 'object' ? lighthouse.audits : {}
  const labMetrics = Object.entries(lab).flatMap(([name, [id, unit]]) => {
    const item = audits[id]
    return numeric(item?.numericValue) && (!item.numericUnit || item.numericUnit === unit || (unit === 'ms' && item.numericUnit === 'millisecond')) ? [{ name, value: item.numericValue, unit }] : []
  })
  const membership = new Map()
  for (const [name, value] of Object.entries(lighthouse?.categories || {})) {
    for (const reference of Array.isArray(value?.auditRefs) ? value.auditRefs : []) if (category[name]) membership.set(reference.id, category[name])
  }
  const opportunities = Object.entries(audits).flatMap(([id, item]) => {
    if (!item || !/^[a-z0-9-]{1,100}$/i.test(id) || !numeric(item.score) || item.score >= 1 ||
        ['manual', 'notApplicable', 'error', 'informative', 'metric'].includes(item.scoreDisplayMode)) return []
    const title = text(item.title, 200)
    if (!title) return []
    return [{ id, title, description: text(item.description, 1000), category: membership.get(id) || 'PERFORMANCE', score: item.score,
      displayValue: text(item.displayValue, 300), ...(numeric(item.details?.overallSavingsMs) ? { savingsMs: item.details.overallSavingsMs } : {}),
      ...(numeric(item.details?.overallSavingsBytes) ? { savingsBytes: item.details.overallSavingsBytes } : {}) }]
  }).slice(0, 30)
  const records = new Map()
  if (data.loadingExperience) {
    const record = psiField(data.loadingExperience, data.loadingExperience.origin_fallback ? 'ORIGIN' : 'PAGE', requestedUrl, fetchedAt)
    if (record) records.set(record.scope, record)
  }
  if (data.originLoadingExperience) {
    const record = psiField(data.originLoadingExperience, 'ORIGIN', requestedUrl, fetchedAt)
    if (record) records.set('ORIGIN', record)
  }
  let finalUrl
  try { if (lighthouse?.finalUrl || data.id) finalUrl = normalizeWebsiteUrl(lighthouse?.finalUrl || data.id) }
  catch { throw new PerformanceError('PAGESPEED_INVALID_RESPONSE', 'PageSpeed returned an unsupported destination.') }
  const result = { status: available && (Object.keys(scores).length || labMetrics.length) ? 'AVAILABLE' : 'UNAVAILABLE', fetchedAt,
    ...(date(lighthouse?.fetchTime || data.analysisUTCTimestamp) ? { measuredAt: date(lighthouse?.fetchTime || data.analysisUTCTimestamp) } : {}),
    ...(finalUrl ? { finalUrl } : {}), lighthouseVersion: text(lighthouse?.lighthouseVersion, 100),
    scores, labMetrics, opportunities, fieldData: [...records.values()], retryable: false }
  if (result.status === 'UNAVAILABLE') Object.assign(result, { errorCode: 'PAGESPEED_DATA_UNAVAILABLE', errorMessage: 'Lighthouse measurements are not available for this page.' })
  logs.info({ metrics: labMetrics.length, findings: opportunities.length, fieldScopes: records.size }, 'PageSpeed data normalized')
  return result
}
function collectionDate(value) {
  if (![value?.year, value?.month, value?.day].every(Number.isInteger)) return undefined
  const result = new Date(Date.UTC(value.year, value.month - 1, value.day))
  return result.getUTCFullYear() === value.year && result.getUTCMonth() === value.month - 1 && result.getUTCDate() === value.day ? result : undefined
}
export function normalizeCrux(data, { url, scope, strategy, fetchedAt = new Date() }) {
  const record = data?.record
  const expected = strategy === 'mobile' ? 'PHONE' : 'DESKTOP'
  if (!record || record.key?.formFactor !== expected || !record.key?.[scope === 'PAGE' ? 'url' : 'origin']) {
    logs.error('CrUX response dimensions did not match the request')
    throw new PerformanceError('CRUX_INVALID_RESPONSE', 'CrUX returned an invalid measurement scope.')
  }
  const metrics = Object.entries(field).flatMap(([name, [, cruxName, unit]]) => {
    const value = decimal(record.metrics?.[cruxName]?.percentiles?.p75)
    return numeric(value) ? [{ name, value, unit, percentile: 75, rating: vitalRating(name, value) }] : []
  })
  let measuredUrl
  try { measuredUrl = normalizeWebsiteUrl(record.key[scope === 'PAGE' ? 'url' : 'origin']) }
  catch { throw new PerformanceError('CRUX_INVALID_RESPONSE', 'CrUX returned an unsupported measurement URL.') }
  const requested = normalizeWebsiteUrl(scope === 'ORIGIN' ? new URL(url).origin : url)
  const normalization = data.urlNormalizationDetails
  const matches = measuredUrl === requested || (scope === 'PAGE' && normalization?.originalUrl === url && normalization?.normalizedUrl === record.key.url)
  if (!matches || new URL(measuredUrl).origin !== new URL(url).origin) throw new PerformanceError('CRUX_INVALID_RESPONSE', 'CrUX returned a different website.')
  const start = collectionDate(record.collectionPeriod?.firstDate)
  const end = collectionDate(record.collectionPeriod?.lastDate || record.collectionPeriod?.endDate)
  logs.info({ scope, metrics: metrics.length }, 'CrUX field measurements normalized')
  return fieldRecord(metrics, { source: 'CRUX_API', scope, url: measuredUrl, fetchedAt,
    ...(start ? { collectionStart: start } : {}), ...(end ? { collectionEnd: end } : {}) })
}

export function performanceFindings(performance) {
  const findings=[]
  for (const strategy of ['mobile','desktop']) {
    const device=performance?.[strategy]
    if (!device) continue
    for (const item of device.opportunities || []) findings.push({code:'PSI_'+strategy.toUpperCase()+'_'+item.id,
      category:item.category,severity:'MEDIUM',title:item.title,description:item.description || item.title,
      affectedPage:device.finalUrl || performance.requestedUrl,evidence:item.displayValue || (Number.isFinite(item.savingsMs)?item.savingsMs+' ms potential lab savings':'Lighthouse failed check')})
    for (const record of device.fieldData || []) for (const metric of record.metrics || []) {
      if (metric.rating==='GOOD') continue
      findings.push({code:'CRUX_'+strategy.toUpperCase()+'_'+record.scope+'_'+metric.name,category:'PERFORMANCE',
        severity:metric.rating==='POOR'?'HIGH':'MEDIUM',title:'Field '+metric.name+' '+metric.rating.toLowerCase().replaceAll('_',' '),
        description:'The 75th percentile of '+record.scope.toLowerCase()+' real-user '+metric.name+' is outside the good threshold.',
        affectedPage:record.url,evidence:metric.value+' '+metric.unit+' at p75 ('+strategy+')'})
    }
  }
  return findings
}
