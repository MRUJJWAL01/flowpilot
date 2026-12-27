import http from 'node:http'
import robotsParser from 'robots-parser'
import https from 'node:https'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { createGunzip, createInflate, createBrotliDecompress } from 'node:zlib'
import { Transform } from 'node:stream'
import ipaddr from 'ipaddr.js'
import { AuditError } from '../audit/auditErrors.js'
import { logs } from '../../config/logger.js'

const wellKnownNat64Prefix = ipaddr.parseCIDR('64:ff9b::/96')

export function normalizeWebsiteUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 4096 || /[\p{Cc}\\]/u.test(value)) {
    throw new AuditError('INVALID_URL', 'Enter a valid public HTTP or HTTPS URL')
  }
  const input = value.trim()
  let url
  try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(input) ? input : 'https://' + input) }
  catch { throw new AuditError('INVALID_URL', 'Enter a valid public HTTP or HTTPS URL') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port || !url.hostname) {
    throw new AuditError('UNSAFE_URL', 'Use a public HTTP or HTTPS URL on its default port without credentials')
  }
  url.hash = ''
  url.hostname = url.hostname.replace(/\.$/, '')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (/^(?:localhost|.*\.(?:localhost|local|internal|test))$/i.test(host)) throw new AuditError('UNSAFE_URL', 'Internal website addresses are not allowed')
  if (isIP(host)) assertPublicAddress(host)
  return url.href
}
export function assertPublicAddress(address) {
  let parsed
  try { parsed = ipaddr.parse(address) } catch { throw new AuditError('SSRF_BLOCKED', 'The website resolved to an unsupported network address') }
  if (parsed.kind() === 'ipv6' && parsed.isIPv4MappedAddress()) parsed = parsed.toIPv4Address()
  if (parsed.kind() === 'ipv6' && parsed.match(wellKnownNat64Prefix)) {
    parsed = ipaddr.fromByteArray(parsed.toByteArray().slice(12))
  }
  if (parsed.range() !== 'unicast') throw new AuditError('SSRF_BLOCKED', 'Private, local and reserved network addresses are not allowed')
  return address
}
export async function resolvePublicTarget(value, resolver = lookup) {
  const url = new URL(normalizeWebsiteUrl(value))
  const host = url.hostname.replace(/^\[|\]$/g, '')
  let records
  try { records = isIP(host) ? [{ address: host, family: isIP(host) }] : await resolver(host, { all: true, verbatim: true }) }
  catch (error) { throw new AuditError('DNS_FAILURE', 'The website hostname could not be resolved', !['ENOTFOUND', 'ENODATA'].includes(error.code)) }
  if (!records.length) throw new AuditError('DNS_FAILURE', 'The website hostname has no public addresses')
  records.forEach((record) => assertPublicAddress(record.address))
  return { url, address: records[0].address, family: records[0].family }
}
let active = 0
const waiting = []
async function acquire(signal) {
  signal.throwIfAborted()
  if (active < 8) { active++; return }
  if (waiting.length >= 100) throw new AuditError('REQUEST_BUSY', 'Website validation is busy. Try again shortly.', true)
  await new Promise((resolve, reject) => {
    const item = { resolve: () => { signal.removeEventListener('abort', abort); resolve() } }
    const abort = () => { const index = waiting.indexOf(item); if (index >= 0) waiting.splice(index, 1); reject(signal.reason) }
    waiting.push(item)
    signal.addEventListener('abort', abort, { once: true })
  })
}
function release() { const next = waiting.shift(); if (next) next.resolve(); else active-- }
export function createSafeHttpClient({ resolver = lookup, httpRequest = http.request, httpsRequest = https.request } = {}) {
  return async function request(value, options = {}) {
    const timeoutMs = Math.min(60000, Math.max(1, options.timeoutMs || 10000))
    const maxBytes = Math.min(2097152, Math.max(1, options.maxBytes || 2097152))
    const deadline = AbortSignal.timeout(timeoutMs)
    const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
    let acquired = false
    let abortLookup
    try {
      await acquire(signal); acquired = true
      const resolved = await Promise.race([resolvePublicTarget(value, resolver), new Promise((_, reject) => {
        abortLookup = () => reject(signal.reason)
        signal.addEventListener('abort', abortLookup, { once: true })
      })])
      signal.throwIfAborted()
      const { url, address, family } = resolved
      const start = performance.now()
      const response = await new Promise((resolve, reject) => {
        const send = url.protocol === 'https:' ? httpsRequest : httpRequest
        const req = send(url, { method: 'GET', agent: false, family, autoSelectFamily: false, signal,
          lookup: (_hostname, settings, callback) => settings.all
            ? callback(null, [{ address, family }]) : callback(null, address, family),
          headers: { 'User-Agent': 'FlowPilotBot/1.0', Accept: 'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9',
            'Accept-Encoding': 'gzip, deflate, br' },
        }, async (res) => {
          let downloadedBytes = 0
          let decoded
          try {
            const headers = res.headers
            const statusCode = res.statusCode
            if (statusCode < 200 || statusCode >= 300) {
              res.destroy()
              resolve({ url: url.href, statusCode, headers, body: Buffer.alloc(0), redirectCount: 0, downloadedBytes: 0, responseTimeMs: Math.round(performance.now() - start) })
              return
            }
            const mime = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase()
            if (mime && !/^(?:text\/(?:html|plain|xml)|application\/(?:xhtml\+xml|xml))$/.test(mime)) throw new AuditError('UNSUPPORTED_CONTENT', 'The website returned unsupported non-HTML content')
            if (Number(headers['content-length']) > maxBytes) throw new AuditError('RESPONSE_TOO_LARGE', 'The website response exceeds the size limit')
            const bounded = new Transform({ transform(chunk, _encoding, done) {
              downloadedBytes += chunk.length
              done(downloadedBytes > maxBytes ? new AuditError('RESPONSE_TOO_LARGE', 'The website response exceeds the size limit') : null, chunk)
            } })
            const encoding = String(headers['content-encoding'] || 'identity').trim().toLowerCase()
            const decompress = { gzip: createGunzip, deflate: createInflate, br: createBrotliDecompress }[encoding]
            if (encoding !== 'identity' && !decompress) throw new AuditError('UNSUPPORTED_CONTENT', 'The website uses unsupported response compression')
            decoded = decompress ? bounded.pipe(decompress()) : bounded
            res.on('error', (error) => bounded.destroy(error))
            bounded.on('error', (error) => { if (decoded !== bounded) decoded.destroy(error) })
            res.pipe(bounded)
            const chunks = []
            let size = 0
            for await (const chunk of decoded) {
              size += chunk.length
              if (size > maxBytes) throw new AuditError('RESPONSE_TOO_LARGE', 'The decompressed website response exceeds the size limit')
              chunks.push(chunk)
            }
            resolve({ url: url.href, statusCode, headers, body: Buffer.concat(chunks), redirectCount: 0,
              downloadedBytes, responseTimeMs: Math.round(performance.now() - start) })
          } catch (error) { res.destroy(); decoded?.destroy(); reject(error) }
        })
        req.on('error', reject)
        req.setTimeout(timeoutMs, () => req.destroy(new AuditError('REQUEST_TIMEOUT', 'The website request timed out', true)))
        req.end()
      })
      logs.info({ status: response.statusCode, bytes: response.downloadedBytes }, 'Safe website request completed')
      return response
    } catch (error) {
      const problem = error instanceof AuditError ? error : new AuditError(signal.aborted ? 'REQUEST_TIMEOUT' : 'CONNECTION_FAILURE',
        signal.aborted ? 'The website request timed out' : 'The website could not be reached securely', true)
      logs.error({ code: problem.code }, 'Safe website request failed')
      throw problem
    } finally { if (abortLookup) signal.removeEventListener('abort', abortLookup); if (acquired) release() }
  }
}
export const safeRequest = createSafeHttpClient()
export async function validatePublicWebsite(value, { request = safeRequest, signal } = {}) {
  const limit = AbortSignal.timeout(8000)
  const validationSignal = signal ? AbortSignal.any([signal, limit]) : limit
  const original = normalizeWebsiteUrl(value)
  const policies = new Map()
  async function checkRobots(value) {
    const target = new URL(value)
    if (!policies.has(target.origin)) {
      let robotsUrl = new URL('/robots.txt', target).href
      let policy
      for (let redirects = 0; redirects <= 5; redirects++) {
        const response = await request(robotsUrl, { timeoutMs: 10000, maxBytes: 524288, signal: validationSignal })
        if ([301,302,303,307,308].includes(response.statusCode)) {
          if (redirects === 5 || !response.headers.location) throw new AuditError('REDIRECT_LIMIT', 'Crawler configuration has an invalid redirect chain')
          const next = normalizeWebsiteUrl(new URL(response.headers.location, robotsUrl).href)
          if (new URL(next).origin !== target.origin) throw new AuditError('UNSAFE_REDIRECT', 'Crawler configuration redirected outside the website origin')
          robotsUrl = next; continue
        }
        if ([404,410].includes(response.statusCode)) policy = robotsParser(robotsUrl, 'User-agent: *\nAllow: /')
        else {
          if ([401,403,429].includes(response.statusCode)) throw new AuditError('CRAWLER_BLOCKED', 'The website restricts automated access')
          if (response.statusCode !== 200) throw new AuditError('ROBOTS_UNAVAILABLE', 'Crawler configuration could not be checked', true)
          const text = response.body.toString('utf8')
          if (/<(?:!doctype\s+html|html|head|body)\b/i.test(text)) logs.info('Parsing applicable robots rules from an HTML fallback response')
          policy = robotsParser(robotsUrl, text)
        }
        break
      }
      policies.set(target.origin, policy)
    }
    if (policies.get(target.origin)?.isAllowed(value, 'FlowPilotBot/1.0') !== true) throw new AuditError('ROBOTS_RESTRICTED', 'robots.txt does not allow this page to be audited')
  }
  let current = original
  for (let hop = 0; hop <= 5; hop++) {
    await checkRobots(current)
    const response = await request(current, { timeoutMs: 10000, maxBytes: 2097152, signal: validationSignal })
    if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
      if (hop === 5 || !response.headers.location) throw new AuditError('REDIRECT_LIMIT', 'The website returned too many or invalid redirects')
      const next = normalizeWebsiteUrl(new URL(response.headers.location, current).href)
      if (current.startsWith('https:') && !next.startsWith('https:')) throw new AuditError('UNSAFE_REDIRECT', 'An HTTPS website redirected to an insecure connection')
      current = next
      continue
    }
    if ([401, 403, 429].includes(response.statusCode)) throw new AuditError('CRAWLER_BLOCKED', 'The website restricts automated access. Choose a publicly accessible page.')
    if (response.statusCode < 200 || response.statusCode >= 300) throw new AuditError('WEBSITE_UNAVAILABLE', 'The website did not return a successful public page', response.statusCode >= 500)
    const html = response.body.toString('utf8', 0, 2048)
    if (!response.body.length || !/text\/html|application\/xhtml\+xml/i.test(response.headers['content-type'] || '') && !/<(?:!doctype\s+html|html|head|body|title)\b/i.test(html)) {
      throw new AuditError('UNSUPPORTED_CONTENT', 'Use a website URL that returns an HTML page')
    }
    return { url: original, finalUrl: current, validatedAt: new Date() }
  }
}
