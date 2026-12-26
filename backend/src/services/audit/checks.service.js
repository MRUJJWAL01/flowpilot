export const cleanText = (value, limit = 400) => String(value ?? '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, limit)

export function createCheckRecorder(url) {
  const checks = []
  const issues = []
  function record(code, category, passed, title, evidence, recommendation, severity = 'MEDIUM', description = title) {
    const status = passed === null ? 'UNMEASURED' : passed ? 'PASSED' : 'FAILED'
    checks.push({ code, category, status, title, evidence: cleanText(evidence) })
    if (status === 'FAILED') issues.push({ code, category, severity, title, description,
      affectedPage: url, evidence: cleanText(evidence), recommendation })
  }
  return { checks, issues, record }
}
