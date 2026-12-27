import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, CircleAlert, RefreshCw } from 'lucide-react'
import { logs } from '../../../utils/logs.js'
import AuditScore from './AuditScore.jsx'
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
import PerformanceResults from './PerformanceResults.jsx'
import AuditHistoryComparison from './AuditHistoryComparison.jsx'

const active = (audit) => ['QUEUED', 'RUNNING'].includes(audit?.status)
const performanceActive = (audit) => ['PENDING', 'PROCESSING'].includes(audit?.performance?.status)
const poll = (query) => !query.state.error && (active(query.state.data) || performanceActive(query.state.data)) ? 3000 : false
const statuses = { QUEUED: 'Queued', RUNNING: 'Running', COMPLETED: 'Completed', FAILED: 'Failed' }
const categories = { seo: 'SEO', performance: 'Performance', accessibility: 'Accessibility', bestPractices: 'Best practices' }
const number = (value, suffix = '') => Number.isFinite(value) ? value.toLocaleString() + suffix : 'Not measured'
const severityStyles = { HIGH: 'text-danger', MEDIUM: 'text-warning', LOW: 'text-muted' }
const statusStyles = { COMPLETED: 'text-success', FAILED: 'text-danger', QUEUED: 'text-warning', RUNNING: 'text-primary' }
export function AuditReport({ audit }) {
  const [severity, setSeverity] = useState('ALL')
  const filterId = useId()
  if (!audit) return <p className="text-sm text-muted">No audits yet.</p>
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 }
  const issues = audit.issues.filter((issue) => severity === 'ALL' || issue.severity === severity)
    .sort((a,b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3))
  const totalPages = audit.report?.totalPages ?? audit.crawledPages.length
  return <section aria-label="Audit report" className="space-y-6">
    <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h3 className="font-semibold">Website health</h3>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <span className={'flex items-center gap-2 font-medium ' + (statusStyles[audit.status] || 'text-muted')}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{statuses[audit.status]}</span>
          {(audit.report?.auditDate || audit.startedAt) && <span className="text-muted">{formatDate(audit.report?.auditDate || audit.startedAt)}</span>}
        </div>
      </div>
      {audit.attemptCount > 1 && <p className="mt-3 text-xs text-muted">Attempt {audit.attemptCount}{audit.nextRetryAt ? ' - Retry at ' + formatDate(audit.nextRetryAt) : ''}</p>}
      {audit.status === 'FAILED' && <div className="mt-4"><Alert>{audit.errorMessage || 'The audit could not be completed.'}</Alert></div>}
      {audit.status === 'COMPLETED' && <>
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 py-7 sm:grid-cols-3 xl:grid-cols-5">
          <AuditScore label="Overall score" value={audit.overallScore} />
          {Object.entries(categories).map(([key, label]) => <AuditScore key={key} label={label} value={audit.categoryScores?.[key]} />)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted">
          <p>{totalPages} {totalPages === 1 ? 'page' : 'pages'} checked. HTTP and HTML checks.</p>
          <div aria-label="Score ranges" className="flex flex-wrap gap-4">
            <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-danger" />0-49</span>
            <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-warning" />50-89</span>
            <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-success" />90-100</span>
          </div>
        </div>
      </>}
    </div>
    {audit.status === 'COMPLETED' && <>
      <PerformanceResults performance={audit.performance} />
      <section aria-label="Audit findings" className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
          <h3 className="font-semibold">Issues <span className="ml-1 text-sm font-normal text-muted">({audit.issues.length})</span></h3>
          <div className="flex items-center gap-2"><label htmlFor={filterId} className="text-sm text-muted">Severity</label>
            <select id={filterId} value={severity} onChange={(event) => { setSeverity(event.target.value); logs.info('Audit findings filter changed') }} className="min-h-11 rounded-lg border border-border bg-surface px-3 text-sm">
              <option value="ALL">All</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option>
            </select></div>
        </div>
        {!issues.length ? <p className="p-5 text-sm text-muted">No issues match this filter.</p> : <ul className="divide-y divide-border">
          {issues.map((issue, index) => <li key={issue.code + issue.affectedPage + index}>
            <details className="group" open={issue.severity === 'HIGH'}>
              <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
                <CircleAlert aria-hidden="true" className={'size-4 shrink-0 ' + (severityStyles[issue.severity] || 'text-muted')} />
                <div className="min-w-0 flex-1"><h4 className="break-words text-sm font-medium">{issue.title}</h4>
                  <p className="mt-1 text-xs capitalize text-muted">{issue.category.replaceAll('_', ' ').toLowerCase()}</p></div>
                <span className={'shrink-0 text-xs font-medium capitalize ' + (severityStyles[issue.severity] || 'text-muted')}>{issue.severity.toLowerCase()}</span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-3 border-t border-border bg-canvas/50 px-5 py-4 text-sm sm:pl-12">
                {issue.description?.trim().toLowerCase() !== issue.title.trim().toLowerCase() && <p>{issue.description}</p>}
                <p className="break-all text-xs text-muted">{issue.affectedPage}</p>
                {issue.evidence && <p className="break-words text-muted">{issue.evidence}</p>}
                <div className="border-l-2 border-primary/40 pl-3"><p className="mb-1 text-xs font-medium text-primary">How to fix</p>
                  <p className="break-words">{issue.recommendation}</p></div>
              </div>
            </details>
          </li>)}
        </ul>}
      </section>
      <details className="group overflow-hidden rounded-xl border border-border bg-surface text-sm">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 p-5 font-semibold [&::-webkit-details-marker]:hidden">
          Pages checked <span className="flex items-center gap-3 text-muted"><span className="font-normal">{audit.crawledPages.length}</span><ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" /></span>
        </summary>
        <div className="relative overflow-x-auto border-t border-border">
          <table className="w-full min-w-[600px] text-left text-sm">
            <caption className="sr-only">Crawled page metrics</caption>
            <thead className="bg-canvas text-muted"><tr>{['Page', 'HTTP', 'Response time', 'HTML size', 'HTTPS'].map((label) => <th key={label} scope="col" className="px-5 py-3 font-medium">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">{audit.crawledPages.map((page) => <tr key={page.url}>
              <th scope="row" className="max-w-xs break-all px-5 py-3 font-normal">{page.url}{page.errorMessage && <span className="mt-1 block text-danger">{page.errorMessage}</span>}</th>
              <td className="px-5 py-3">{number(page.metrics?.httpStatus)}</td><td className="px-5 py-3">{number(page.metrics?.responseTimeMs, ' ms')}</td>
              <td className="px-5 py-3">{number(page.metrics?.htmlBytes, ' bytes')}</td><td className="px-5 py-3">{page.metrics?.https === undefined ? 'Not measured' : page.metrics.https ? 'Yes' : 'No'}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
      <details className="text-sm text-muted"><summary className="cursor-pointer py-2">Audit limitations</summary>
        <ul className="mt-2 list-disc space-y-2 pl-5">{audit.report?.limitations?.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul>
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
  return <div className="space-y-6">
    {website && Number.isSafeInteger(minAuditIntervalMinutes) && minAuditIntervalMinutes > 0 &&
      <AuditRunControls key={websiteId} websiteId={websiteId} website={website} minAuditIntervalMinutes={minAuditIntervalMinutes}
        latest={latest.data} onQueued={() => queryClient.invalidateQueries({ queryKey: key })} />}
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-base font-semibold">Audits</h2>
      <Button variant="outline" leadingIcon={RefreshCw} loading={history.isFetching || latest.isFetching} onClick={() => { void history.refetch(); void latest.refetch(); if (selected) void detail.refetch() }}>Refresh</Button></div>
    {!latest.data && website?.status === 'ACTIVE' && <p role="status" className="text-sm text-muted">Initial audit scheduled.</p>}
    {selected && <Button variant="ghost" onClick={() => setSelected(null)}>View latest</Button>}
    {selected && detail.isPending ? <LoadingSpinner label="Loading report" /> : selected && detail.isError
      ? <ErrorState title="Unable to load report" message={detail.error.message} onRetry={() => detail.refetch()} retrying={detail.isFetching} />
      : <AuditReport key={selected || 'latest'} audit={selected ? detail.data : latest.data} />}
    {(selected ? detail.data : latest.data)?.status === 'COMPLETED' && <AISuggestions
      key={selected || latest.data.id} websiteId={websiteId} auditId={selected || latest.data.id} />}
    <AuditHistoryComparison history={history.data.audits} websiteId={websiteId} userId={user.id} latest={latest.data} />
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
