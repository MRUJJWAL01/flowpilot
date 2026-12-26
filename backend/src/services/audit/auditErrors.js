export class AuditError extends Error {
  constructor(code, message, retryable = false) {
    super(message)
    this.name = 'AuditError'
    this.code = code
    this.retryable = retryable
  }
}
