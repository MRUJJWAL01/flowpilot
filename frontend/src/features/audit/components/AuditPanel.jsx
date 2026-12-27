import { useEffect, useId, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth.js'
import { auditApi } from '../audit.api.js'
import { formatDateTime as formatDate } from '../../../utils/formatters.js'
import Button from '../../../components/ui/Button.jsx'
import Alert from '../../../components/ui/Alert.jsx'
import LoadingSpinner from '../../../components/ui/LoadingSpinner.jsx'
import ErrorState from '../../../components/common/ErrorState.jsx'

import AuditRunControls from './AuditRunControls.jsx'
import AISuggestions from '../../ai/components/AISuggestions.jsx'

const active = (audit) => ['QUEUED', 'RUNNING'].includes(audit?.status)
const poll = (query) => !query.state.error && active(query.state.data) ? 3000 : false
const statuses = { QUEUED: 'Queued', RUNNING: 'Running', COMPLETED: 'Completed', FAILED: 'Failed' }
const categories = { seo: 'SEO', performance: 'Performance', accessibility: 'Accessibility', bestPractices: 'Best practices' }
const number = (value, suffix = '') => Number.isFinite(value) ? value.toLocaleString() + suffix : 'Not measured'
export function AuditReport({ audit }) {
  const [severity, setSeverity] = useState('ALL')
  const filterId = useId()
  if (!audit) return <p className="text-sm text-muted">No audits yet.</p>
  const issues = audit.issues.filter((issue) => severity === 'ALL' || issue.severity === severity)
  return <section aria-label="Audit report" className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm font-medium">{statuses[audit.status]}</p>
      {(audit.report?.auditDate || audit.startedAt) && <p className="text-sm text-muted">{formatDate(audit.report?.auditDate || audit.startedAt)}</p>}
    </div>
    {audit.attemptCount > 0 && <p className="text-sm text-muted">Attempt {audit.attemptCount}{audit.nextRetryAt ? ' ? Retry at ' + formatDate(audit.nextRetryAt) : ''}</p>}
    {audit.status === 'FAILED' && <Alert>{audit.errorMessage || 'The audit could not be completed.'}</Alert>}
    {audit.status === 'COMPLETED' && <>
      <div className="grid gap-5 sm:grid-cols-[140px_1fr]">
        <div><h3 className="text-sm text-muted">Overall score</h3><p className="mt-1 text-3xl font-semibold">{audit.overallScore ?? 'Not measured'}{audit.overallScore !== null && <span className="text-sm font-normal text-muted"> / 100</span>}</p></div>
        <dl className="grid gap-4 sm:grid-cols-2">
          {Object.entries(categories).map(([key, label]) => <div key={key}>
            <div className="mb-1 flex justify-between gap-2 text-sm"><dt>{label}</dt><dd>{number(audit.categoryScores?.[key])}</dd></div>
            {Number.isFinite(audit.categoryScores?.[key]) && <meter min="0" max="100" value={audit.categoryScores[key]} aria-label={label + ' score'} className="block h-2 w-full" />}
          </div>)}
        </dl>
      </div>
      <p className="text-sm text-muted">{audit.report?.totalPages ?? audit.crawledPages.length} pages crawled. HTTP and HTML indicators; Core Web Vitals are not measured.</p>
      <div className="relative overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[600px] text-left text-sm">
          <caption className="sr-only">Crawled page metrics</caption>
          <thead className="bg-canvas text-muted"><tr>{['Page', 'HTTP', 'Response time', 'HTML size', 'HTTPS'].map((label) => <th key={label} scope="col" className="px-4 py-3 font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">{audit.crawledPages.map((page) => <tr key={page.url}>
            <th scope="row" className="max-w-xs break-all px-4 py-3 font-normal">{page.url}{page.errorMessage && <span className="mt-1 block text-danger">{page.errorMessage}</span>}</th>
            <td className="px-4 py-3">{number(page.metrics?.httpStatus)}</td>
            <td className="px-4 py-3">{number(page.metrics?.responseTimeMs, ' ms')}</td>
            <td className="px-4 py-3">{number(page.metrics?.htmlBytes, ' bytes')}</td>
            <td className="px-4 py-3">{page.metrics?.https === undefined ? 'Not measured' : page.metrics.https ? 'Yes' : 'No'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Issues</h3>
        <div className="flex items-center gap-2"><label htmlFor={filterId} className="text-sm text-muted">Severity</label>
          <select id={filterId} value={severity} onChange={(event) => setSeverity(event.target.value)} className="min-h-11 rounded-lg border border-border bg-surface px-3 text-sm">
            <option value="ALL">All</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option>
          </select></div>
      </div>
      {!issues.length ? <p className="text-sm text-muted">No issues match this filter.</p> : <ul className="divide-y divide-border rounded-lg border border-border">
        {issues.map((issue, index) => <li key={issue.code + issue.affectedPage + index} className="space-y-2 p-4">
          <h4 className="text-sm font-medium">{issue.title}</h4>
          <p className="text-xs text-muted">{issue.category.replaceAll('_', ' ')} · {issue.severity}</p>
          <p className="text-sm">{issue.description}</p><p className="break-all text-xs text-muted">{issue.affectedPage}</p>
          {issue.evidence && <p className="break-words text-sm text-muted">{issue.evidence}</p>}
          <p className="text-sm">{issue.recommendation}</p>
        </li>)}
      </ul>}
      <details className="text-sm text-muted"><summary className="cursor-pointer py-2">Audit limitations</summary>
        <ul className="mt-2 list-disc space-y-2 pl-5">{audit.report?.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul>
      </details>
    </>}
  </section>
}
export default function AuditPanel({ websiteId, website, minAuditIntervalMinutes, initialAuditId = null }) {
  const queryClient = useQueryClient()
  const previous = useRef(null)
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(initialAuditId)
  const key = ['audits', user.id, websiteId]
  const history = useQuery({ queryKey: [...key, 'history', page], queryFn: ({ signal }) => auditApi.history(websiteId, page, signal) })
  const latest = useQuery({ queryKey: [...key, 'latest'], queryFn: ({ signal }) => auditApi.latest(websiteId, signal), refetchInterval: (query) => poll(query) || (!query.state.error && website?.status === 'ACTIVE' && !query.state.data && website.nextAuditAt && new Date(website.nextAuditAt).getTime() <= Date.now() ? 3000 : false) })
  const detail = useQuery({ queryKey: [...key, selected], enabled: Boolean(selected), queryFn: ({ signal }) => auditApi.details(websiteId, selected, signal), refetchInterval: poll })
  useEffect(() => {
    if (website?.lastAuditAt || website?.nextAuditAt) {
      void queryClient.invalidateQueries({ queryKey: ['audits', user.id, websiteId] })
    }
  }, [website?.lastAuditAt, website?.nextAuditAt, queryClient, user.id, websiteId])
  useEffect(() => {
    const current = latest.data
    if (current && !active(current) && (active(previous.current) ||
        (current.status === 'COMPLETED' && previous.current?.id !== current.id))) {
      void queryClient.invalidateQueries({ queryKey: ['audits', user.id, websiteId] })
      void queryClient.invalidateQueries({ queryKey: ['websites'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard', user.id] })
    }
    previous.current = current
  }, [latest.data, queryClient, user.id, websiteId])
  if (history.isPending || latest.isPending) return <LoadingSpinner label="Loading audits" />
  if (history.isError || latest.isError) return <ErrorState title="Unable to load audits" message={(history.error || latest.error).message}
    retrying={history.isFetching || latest.isFetching} onRetry={() => { void history.refetch(); void latest.refetch() }} />
  const trend = history.data.audits.filter((audit) => audit.status === 'COMPLETED' && Number.isFinite(audit.overallScore)).slice().reverse()
  return <div className="space-y-6">
    {website && Number.isSafeInteger(minAuditIntervalMinutes) && minAuditIntervalMinutes > 0 &&
      <AuditRunControls key={websiteId} websiteId={websiteId} website={website} minAuditIntervalMinutes={minAuditIntervalMinutes}
        latest={latest.data} onQueued={() => queryClient.invalidateQueries({ queryKey: key })} />}
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-base font-semibold">Audits</h2>
      <Button variant="outline" loading={history.isFetching || latest.isFetching} onClick={() => { void history.refetch(); void latest.refetch(); if (selected) void detail.refetch() }}>Refresh</Button></div>
    {!latest.data && website?.status === 'ACTIVE' && <p role="status" className="text-sm text-muted">Initial audit scheduled.</p>}
    {selected && <Button variant="ghost" onClick={() => setSelected(null)}>View latest</Button>}
    {selected && detail.isPending ? <LoadingSpinner label="Loading report" /> : selected && detail.isError
      ? <ErrorState title="Unable to load report" message={detail.error.message} onRetry={() => detail.refetch()} retrying={detail.isFetching} />
      : <AuditReport key={selected || 'latest'} audit={selected ? detail.data : latest.data} />}
    {(selected ? detail.data : latest.data)?.status === 'COMPLETED' && <AISuggestions
      key={selected || latest.data.id} websiteId={websiteId} auditId={selected || latest.data.id} />}
    {trend.length >= 2 && <figure className="space-y-2"><figcaption className="text-sm font-semibold">Recent score trend</figcaption>
      <svg viewBox="0 0 600 120" role="img" aria-label={trend.map((audit) => formatDate(audit.createdAt) + ': ' + audit.overallScore).join('; ')} className="h-32 w-full text-primary">
        <line x1="10" y1="110" x2="590" y2="110" stroke="currentColor" opacity="0.2" />
        <polyline fill="none" stroke="currentColor" strokeWidth="2" points={trend.map((audit, index) => (10 + index * 580 / (trend.length - 1)) + ',' + (110 - audit.overallScore)).join(' ')} />
      </svg><p className="text-xs text-muted">Completed audits on this history page, oldest to newest. Scores range from 0 to 100.</p></figure>}
    {history.data.audits.length > 0 && <section aria-label="Audit history" className="space-y-3">
      <h3 className="text-sm font-semibold">History</h3>
      <div className="relative overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[480px] text-left text-sm">
        <caption className="sr-only">Audit history</caption>
        <thead className="bg-canvas text-muted"><tr>{['Date', 'Status', 'Score', ''].map((label) => <th scope="col" key={label} className="px-4 py-3 font-medium">{label || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">{history.data.audits.map((audit) => <tr key={audit.id}>
          <td className="px-4 py-3">{formatDate(audit.startedAt || audit.createdAt)}</td>
          <td className="px-4 py-3">{statuses[audit.status]}</td><td className="px-4 py-3">{number(audit.overallScore)}</td>
          <td className="px-4 py-3"><Button size="small" variant="ghost" onClick={() => setSelected(audit.id)} aria-label={'View audit from ' + formatDate(audit.startedAt || audit.createdAt)}>View report</Button></td>
        </tr>)}</tbody>
      </table></div>
      {history.data.meta.totalPages > 1 && <div className="flex items-center justify-between gap-3">
        <Button variant="outline" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
        <span className="text-sm text-muted">Page {page} of {history.data.meta.totalPages}</span>
        <Button variant="outline" disabled={page === history.data.meta.totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
      </div>}
    </section>}
  </div>
}
