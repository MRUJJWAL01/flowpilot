export class PerformanceError extends Error {
  constructor(code, message, { retryable = false, retryAfterMs = 0 } = {}) {
    super(message)
    this.name = 'PerformanceError'
    this.code = code
    this.retryable = retryable
    this.retryAfterMs = Math.min(86400000, Math.max(0, Number.isFinite(retryAfterMs) ? retryAfterMs : 0))
  }
}
