import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuditReport } from '../features/audit/components/AuditPanel.jsx'

const base = { status: 'COMPLETED', overallScore: 73,
  categoryScores: { seo: 80, performance: 70, accessibility: 60, bestPractices: 90 },
  report: { auditDate: '2026-12-26T10:00:00.000Z', totalPages: 1,
    limitations: ['Limited automated HTML checks, not WCAG certification.'] },
  crawledPages: [{ url: 'https://audit.example/', success: true,
    metrics: { httpStatus: 200, https: true, responseTimeMs: 90, htmlBytes: 1200 } }],
  issues: [
    { code: 'TITLE', category: 'SEO', severity: 'HIGH', title: 'Missing title', description: 'The page has no title.',
      affectedPage: 'https://audit.example/', evidence: 'No title element', recommendation: 'Add a descriptive title.' },
    { code: 'ALT', category: 'ACCESSIBILITY', severity: 'LOW', title: 'Missing alt attribute', description: 'One image lacks alt.',
      affectedPage: 'https://audit.example/', evidence: '1 image', recommendation: 'Review the image alternative text.' },
  ] }

describe('audit report presentation', () => {
  it('shows only actual scores, measured HTTP metrics and explicit measurement limits', () => {
    render(<AuditReport audit={base} />)
    expect(screen.getByText('73')).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'SEO score' })).toHaveAttribute('aria-valuenow', '80')
    expect(screen.getByText('90 ms')).toBeInTheDocument()
    expect(screen.getByText(/PageSpeed data is not available for this historical audit/)).toBeInTheDocument()
  })
  it('filters issue severity and keeps deterministic recommendations visible', async () => {
    render(<AuditReport audit={base} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Severity' }), 'HIGH')
    expect(screen.getByRole('heading', { name: 'Missing title' })).toBeInTheDocument()
    expect(screen.getByText('Add a descriptive title.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Missing alt attribute' })).not.toBeInTheDocument()
  })
  it('presents higher severity issues first without mutating the saved report', () => {
    const source={...base,issues:[...base.issues].reverse()}
    render(<AuditReport audit={source} />)
    const headings=screen.getAllByRole('heading',{level:4})
    expect(headings[0]).toHaveTextContent('Missing title')
    expect(source.issues[0].severity).toBe('LOW')
  })
  it('collapses low-severity findings, omits repeated descriptions and expands page metrics', async () => {
    render(<AuditReport audit={{ ...base, issues: base.issues.map(issue => ({ ...issue, description: issue.title })) }} />)
    expect(screen.getAllByText('Missing title')).toHaveLength(1)
    expect(screen.getByText('Add a descriptive title.')).toBeVisible()
    expect(screen.getByText('Review the image alternative text.')).not.toBeVisible()
    await userEvent.click(screen.getByText('Missing alt attribute'))
    expect(screen.getByText('Review the image alternative text.')).toBeVisible()
    expect(screen.getByRole('table', { name: 'Crawled page metrics', hidden: true })).not.toBeVisible()
    await userEvent.click(screen.getByText('Pages checked'))
    expect(screen.getByRole('table', { name: 'Crawled page metrics' })).toBeVisible()
  })
  it('keeps a measured zero distinct from missing scores', () => {
    render(<AuditReport audit={{ ...base, overallScore: null, categoryScores: { seo: 0 } }} />)
    expect(screen.getByRole('meter', { name: 'SEO score' })).toHaveAttribute('aria-valuenow', '0')
    expect(screen.queryByRole('meter', { name: 'Overall score' })).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Overall score: Not measured' })).toBeInTheDocument()
  })
  it('does not fabricate scores for missing or failed audits', () => {
    const view = render(<AuditReport audit={null} />)
    expect(screen.getByText('No audits yet.')).toBeInTheDocument()
    view.rerender(<AuditReport audit={{ ...base, status: 'FAILED', overallScore: null, errorMessage: 'The website restricts crawling.' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent('The website restricts crawling.')
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
    expect(screen.queryByText('Overall score')).not.toBeInTheDocument()
  })
})
