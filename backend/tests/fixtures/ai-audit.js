export const auditFixture = () => ({
  status: 'COMPLETED', overallScore: 80, categoryScores: { seo: 70, performance: 90, accessibility: 80, bestPractices: 80 },
  report: { websiteUrl: 'https://audit.example/', auditDate: new Date(), totalPages: 1, successfulPages: 1, failedPages: 0,
    scoringVersion: 'html-v1', limitations: ['HTML-only checks.'] },
  crawledPages: [{ url: 'https://audit.example/?token=private', success: true,
    metrics: { httpStatus: 200, htmlBytes: 1234, responseTimeMs: 20, title: '<script>private html</script>' }, checks: [] }],
  issues: [{ code: 'TITLE_LENGTH', category: 'SEO', severity: 'MEDIUM', title: 'Short title',
    description: 'The title is too short.', affectedPage: 'https://audit.example/?token=private',
    evidence: '5 characters', recommendation: 'Use a descriptive title.' }],
})
export const suggestionFixture = () => ({
  summary: 'Review the saved title finding.',
  recommendations: [{ findingCode: 'TITLE_LENGTH:0', title: 'Use a descriptive title', category: 'SEO', priority: 'MEDIUM',
    affectedPage: 'https://audit.example/', problem: 'The title is too short.', evidence: '5 characters',
    recommendedAction: 'Write a concise title describing the page.', expectedBenefit: 'Helps readers understand the page.', difficulty: 'EASY' }],
})
