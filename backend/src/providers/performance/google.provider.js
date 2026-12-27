import axios from 'axios'
import { setTimeout as pause } from 'node:timers/promises'
import { logs } from '../../config/logger.js'
import { resolvePublicTarget } from '../../services/websites/safeHttp.service.js'
import { normalizePageSpeed, normalizeCrux } from '../../services/performance/normalizePerformance.js'
import { PerformanceError } from '../../services/performance/performanceErrors.js'

let queue = Promise.resolve()
let nextRequestAt = 0
const blockedUntil = { pagespeed: 0, crux: 0 }
async function googleSlot(work, { signal, service }) {
  const previous = queue
  let release
  queue = new Promise(resolve => { release = resolve })
  try {
    await previous
    signal?.throwIfAborted()
    if (blockedUntil[service] > Date.now()) throw new PerformanceError('GOOGLE_RATE_LIMITED', 'Google analysis is temporarily rate limited.',
      { retryable: true, retryAfterMs: blockedUntil[service] - Date.now() })
    const delay = Math.max(0, nextRequestAt - Date.now())
    if (delay) await pause(delay, undefined, { signal })
    nextRequestAt = Date.now() + 1000
    return await work()
  } finally { release() }
}
function googleFailure(status, headers, service) {
  const raw = headers?.['retry-after']
  const parsed = Number(raw)
  const delay = raw === undefined ? 0 : Number.isFinite(parsed) ? parsed * 1000 : Date.parse(raw) - Date.now()
  const retryAfterMs = Math.min(86400000, Math.max(0, Number.isFinite(delay) ? delay : 0))
  if (status === 429) {
    blockedUntil[service] = Date.now() + Math.max(30000, retryAfterMs)
    return new PerformanceError('GOOGLE_RATE_LIMITED', 'Google analysis is temporarily rate limited.', { retryable: true, retryAfterMs: Math.max(30000, retryAfterMs) })
  }
  if (status >= 500 || status === 408) return new PerformanceError('GOOGLE_UNAVAILABLE', 'Google analysis is temporarily unavailable.', { retryable: true, retryAfterMs })
  if ([401, 403].includes(status)) return new PerformanceError('GOOGLE_ACCESS_DENIED', 'Google API access is not configured for this service.')
  if (status === 404 && service === 'crux') return new PerformanceError('CRUX_INSUFFICIENT_DATA', 'Not enough real-user data is available.')
  return new PerformanceError('GOOGLE_REQUEST_REJECTED', 'Google could not analyze this page.')
}
export function createGoogleProvider(config, { client = axios, resolver, schedule = googleSlot } = {}) {
  async function request(service, url, { target, strategy, scope, signal } = {}) {
    const timeoutMs = service === 'pagespeed' ? config.timeoutMs : Math.min(config.timeoutMs, 10000)
    const deadline = AbortSignal.timeout(timeoutMs)
    const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline
    const options = { signal: requestSignal, timeout: timeoutMs, maxRedirects: 0, maxContentLength: 8388608,
      maxBodyLength: 16384, validateStatus: () => true, responseType: 'text', transformResponse: [value => value],
      headers: { Accept: 'application/json' } }
    try {
      return await schedule(async () => {
        let abort
        try {
          await Promise.race([resolvePublicTarget(target, resolver), new Promise((_, reject) => {
            abort = () => reject(requestSignal.reason)
            if (requestSignal.aborted) abort()
            else requestSignal.addEventListener('abort', abort, { once: true })
          })])
        } finally { requestSignal.removeEventListener('abort', abort) }
        requestSignal.throwIfAborted()
        const response = service === 'pagespeed' ? await client.get(url, { ...options, params: {
          url: target, strategy, category: ['performance', 'accessibility', 'best-practices', 'seo'],
          ...(config.apiKey ? { key: config.apiKey } : {}), }, paramsSerializer: { indexes: null } })
          : await client.post(url, { [scope === 'PAGE' ? 'url' : 'origin']: scope === 'PAGE' ? target : new URL(target).origin,
            formFactor: strategy === 'mobile' ? 'PHONE' : 'DESKTOP', metrics: ['largest_contentful_paint', 'interaction_to_next_paint', 'cumulative_layout_shift'] },
          { ...options, params: { key: config.cruxApiKey }, headers: { ...options.headers, 'Content-Type': 'application/json' } })
        if (response.status < 200 || response.status >= 300) throw googleFailure(response.status, response.headers, service)
        let data
        try { data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data }
        catch { throw new PerformanceError('GOOGLE_INVALID_RESPONSE', 'Google returned an invalid response.') }
        if (data?.error) throw googleFailure(Number(data.error.code) || 502, response.headers, service)
        const fetchedAt = new Date()
        logs.info({ service, strategy, scope }, 'Google analysis request completed')
        return service === 'pagespeed' ? normalizePageSpeed(data, target, fetchedAt) : normalizeCrux(data, { url: target, scope, strategy, fetchedAt })
      }, { signal: requestSignal, service })
    } catch (error) {
      const failure = error instanceof PerformanceError ? error : new PerformanceError(
        ['SSRF_BLOCKED', 'UNSAFE_URL', 'INVALID_URL', 'DNS_FAILURE'].includes(error.code) ? 'PERFORMANCE_UNSAFE_TARGET' :
          deadline.aborted || requestSignal.aborted || ['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(error.code) ? 'GOOGLE_TIMEOUT' : 'GOOGLE_NETWORK_ERROR',
        'Google analysis could not be completed.', { retryable: error.name === 'AuditError' ? error.retryable : !['SSRF_BLOCKED', 'UNSAFE_URL', 'INVALID_URL'].includes(error.code) })
      logs.error({ service, code: failure.code }, 'Google analysis request failed')
      throw failure
    }
  }
  return {
    pageSpeed: (target, strategy, signal) => request('pagespeed', 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed', { target, strategy, signal }),
    crux: (target, strategy, scope, signal) => {
      if (!config.cruxApiKey) return Promise.reject(new PerformanceError('CRUX_NOT_CONFIGURED', 'Real-user field data is not available.'))
      return request('crux', 'https://chromeuxreport.googleapis.com/v1/records:queryRecord', { target, strategy, scope, signal })
    },
  }
}
