const measured = (value) => Number.isFinite(value) && value >= 0
export function analyzePerformance(metrics, headers, record) {
  const encoding = typeof headers?.['content-encoding'] === 'string' ? headers['content-encoding'].trim().toLowerCase() : ''
  metrics.compression = !headers ? 'unknown' : encoding === 'x-gzip' ? 'gzip' : ['gzip', 'deflate', 'br'].includes(encoding) ? encoding : encoding && encoding !== 'identity' ? 'unknown' : 'identity'
  record('HTTP_RESPONSE_TIME', 'PERFORMANCE', measured(metrics.responseTimeMs) ? metrics.responseTimeMs <= 1000 : null,
    'HTTP response time', measured(metrics.responseTimeMs) ? metrics.responseTimeMs + ' ms' : 'Unavailable',
    'Investigate server and network latency; this is total HTTP request time, not a Core Web Vital.')
  record('HTML_SIZE', 'PERFORMANCE', measured(metrics.htmlBytes) ? metrics.htmlBytes <= 307200 : null,
    'HTML transfer size review', measured(metrics.htmlBytes) ? metrics.htmlBytes + ' decoded bytes' : 'Unavailable',
    'Review large HTML responses and remove unnecessary markup.', 'LOW')
  record('REDIRECT_COUNT', 'PERFORMANCE', measured(metrics.redirectCount) ? metrics.redirectCount <= 2 : null,
    'Redirect chain length', measured(metrics.redirectCount) ? metrics.redirectCount + ' redirects' : 'Unavailable',
    'Use direct internal links and shorten unnecessary redirect chains.', 'LOW')
  record('HTML_COMPRESSION', 'PERFORMANCE', !measured(metrics.htmlBytes) || metrics.compression === 'unknown' ? null
    : metrics.htmlBytes < 1024 || metrics.compression !== 'identity',
  'HTML compression', metrics.compression, 'Enable a supported compression encoding for substantial HTML responses.', 'LOW')
}
