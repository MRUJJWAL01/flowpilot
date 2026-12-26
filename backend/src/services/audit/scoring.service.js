import { AUDIT_CATEGORIES, AUDIT_SCORE_KEYS, AUDIT_WEIGHTS } from '../../constants/audit.js'

export function calculateAuditScores(pages) {
  const checks = pages.flatMap((page) => page.checks || [])
  const categoryScores = {}
  let weighted = 0
  for (const category of AUDIT_CATEGORIES) {
    const measured = checks.filter((check) => check.category === category && ['PASSED', 'FAILED'].includes(check.status))
    const score = measured.length ? Math.round(100 * measured.filter((check) => check.status === 'PASSED').length / measured.length) : 0
    categoryScores[AUDIT_SCORE_KEYS[category]] = Math.max(0, Math.min(100, score))
    weighted += categoryScores[AUDIT_SCORE_KEYS[category]] * AUDIT_WEIGHTS[category]
  }
  return { overallScore: Math.max(0, Math.min(100, Math.round(weighted))), categoryScores,
    coverage: { measured: checks.filter((check) => ['PASSED', 'FAILED'].includes(check.status)).length,
      unmeasured: checks.filter((check) => check.status === 'UNMEASURED').length, total: checks.length } }
}
