import { useId, useRef, useState } from 'react'
import { ChevronDown, Monitor, Smartphone } from 'lucide-react'
import { formatDateTime } from '../../../utils/formatters.js'
import { logs } from '../../../utils/logs.js'
import AuditScore from './AuditScore.jsx'

const labels = { LCP: 'LCP', CLS: 'CLS', FCP: 'FCP', SPEED_INDEX: 'Speed Index', TBT: 'TBT', TTFB: 'TTFB' }
const descriptions = { LCP: 'Largest Contentful Paint', CLS: 'Cumulative Layout Shift', FCP: 'First Contentful Paint',
  SPEED_INDEX: 'Speed Index', TBT: 'Total Blocking Time', TTFB: 'Time to First Byte' }
const ratings = { GOOD: 'Good', NEEDS_IMPROVEMENT: 'Needs improvement', POOR: 'Poor' }
const ratingStyles = { GOOD: 'text-success', NEEDS_IMPROVEMENT: 'text-warning', POOR: 'text-danger' }
const assessment = { PASSED: 'Passed', FAILED: 'Failed', INSUFFICIENT_DATA: 'Insufficient data' }
const devices = [{ key: 'mobile', label: 'Mobile', Icon: Smartphone }, { key: 'desktop', label: 'Desktop', Icon: Monitor }]
const format = (value, unit) => !Number.isFinite(value) ? 'Not available' : unit === 'ms' && value >= 1000
  ? (value / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' s'
  : value.toLocaleString(undefined, { maximumFractionDigits: 3 }) + (unit === 'ms' ? ' ms' : '')

function FieldData({ record }) {
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <h5 className="font-medium">{record.scope === 'PAGE' ? 'Page' : 'Origin'} field data</h5>
      <span className={record.assessment === 'PASSED' ? 'font-medium text-success' : record.assessment === 'FAILED' ? 'font-medium text-danger' : 'text-muted'}>{assessment[record.assessment]}</span>
    </div>
    {record.metrics.length ? <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">{['LCP', 'INP', 'CLS'].map(name => {
      const metric = record.metrics.find(item => item.name === name)
      return <div key={name} className="border-l-2 border-border pl-4">
        <dt className="text-xs text-muted">{name} (p75)</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums">{metric ? format(metric.value, metric.unit) : 'Not available'}</dd>
        {metric && <dd className={'mt-1 flex items-center gap-1.5 text-xs ' + (ratingStyles[metric.rating] || 'text-muted')}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{ratings[metric.rating]}</dd>}
      </div>
    })}</dl> : <p className="text-sm text-muted">{record.status === 'INSUFFICIENT_DATA' ? 'Insufficient real-user data.' : 'Field data not available.'}</p>}
    {record.assessment === 'PASSED' && !record.metrics.some(metric => metric.name === 'INP') && <p className="text-xs text-muted">INP unavailable; assessment uses LCP and CLS.</p>}
    <div className="space-y-1 text-xs text-muted"><p className="break-all">{record.url}</p>
      <p>{record.source === 'CRUX_API' ? 'CrUX API' : 'CrUX via PageSpeed'}{record.collectionStart && record.collectionEnd ? ' - ' + formatDateTime(record.collectionStart) + ' to ' + formatDateTime(record.collectionEnd) : ''}</p></div>
  </div>
}
function DeviceResults({ device, label }) {
  return <section aria-label={label + ' PageSpeed'} className="min-w-0 space-y-6">
    {!device ? <p className="py-4 text-sm text-muted">Not available yet.</p> : <>
      <div className="grid grid-cols-2 gap-x-4 gap-y-7 py-3 lg:grid-cols-4">
        {[['performance', 'Performance'], ['accessibility', 'Accessibility'], ['bestPractices', 'Best practices'], ['seo', 'SEO']]
          .map(([key, name]) => <AuditScore key={key} label={name} value={device.scores[key]} />)}
      </div>
      {device.measuredAt && <p className="text-center text-xs text-muted">Measured {formatDateTime(device.measuredAt)}{device.reused ? ' - Reused result' : ''}</p>}
      {!device.measuredAt && device.fetchedAt && <p className="text-center text-xs text-muted">Retrieved {formatDateTime(device.fetchedAt)}</p>}
      {!!device.labMetrics.length && <div className="border-t border-border pt-5">
        <h4 className="mb-4 text-sm font-semibold">Lab metrics</h4>
        <dl className="grid gap-x-8 sm:grid-cols-2">{device.labMetrics.map(metric => <div key={metric.name} className="flex items-start justify-between gap-4 border-b border-border py-4">
          <dt className="min-w-0 text-sm"><span className="font-medium">{labels[metric.name]}</span>
            {descriptions[metric.name] !== labels[metric.name] && <span className="mt-1 block text-xs text-muted">{descriptions[metric.name]}</span>}</dt>
          <dd className="shrink-0 text-lg font-semibold tabular-nums">{format(metric.value, metric.unit)}</dd>
        </div>)}</dl>
      </div>}
      {device.errorMessage && <p role="status" className="text-sm text-muted">{device.errorMessage}</p>}
      <div className="space-y-5 border-t border-border pt-5">
        <h4 className="text-sm font-semibold">Core Web Vitals <span className="ml-2 font-normal text-muted">Real users</span></h4>
        {device.fieldData.length ? device.fieldData.map(record => <FieldData key={record.scope} record={record} />) : <p className="text-sm text-muted">Field data not available.</p>}
      </div>
      {!!device.opportunities.length && <details className="group border-t border-border pt-2 text-sm">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
          Optimization findings ({device.opportunities.length})<ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
        </summary>
        <ul className="divide-y divide-border">{device.opportunities.slice().sort((a,b) => (a.score ?? 1) - (b.score ?? 1)).map(item => <li key={item.id} className="space-y-2 py-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><h5 className="font-medium">{item.title}</h5>{item.displayValue && <span className="text-xs text-muted">{item.displayValue}</span>}</div>
          {item.description && <p className="break-words text-sm text-muted">{item.description}</p>}
        </li>)}</ul>
      </details>}
    </>}
  </section>
}
export default function PerformanceResults({ performance }) {
  const [selected, setSelected] = useState(0)
  const id = useId()
  const buttons = useRef([])
  function selectDevice(index) {
    setSelected(index)
    logs.info('PageSpeed device view changed')
  }
  function navigate(event, index) {
    let next
    if (event.key === 'ArrowRight') next = (index + 1) % devices.length
    else if (event.key === 'ArrowLeft') next = (index + devices.length - 1) % devices.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = devices.length - 1
    else return
    event.preventDefault()
    selectDevice(next)
    buttons.current[next]?.focus()
  }
  if (!performance) return <p className="text-sm text-muted">PageSpeed data is not available for this historical audit.</p>
  return <section aria-label="PageSpeed and Core Web Vitals" className="overflow-hidden rounded-xl border border-border bg-surface">
    <div className="space-y-2 p-5 sm:p-6"><h3 className="font-semibold">PageSpeed Insights</h3>
      {performance.status !== 'DISABLED' && <p className="text-xs leading-relaxed text-muted">Lighthouse uses a simulated page load; its scores are separate from FlowPilot health. Core Web Vitals use real-user field data.</p>}
    </div>
    {performance.status === 'DISABLED' ? <p className="px-5 pb-5 text-sm text-muted sm:px-6">PageSpeed analysis is disabled.</p> : <>
      <div role="tablist" aria-label="PageSpeed device" className="flex gap-1 border-y border-border bg-canvas/50 px-5 sm:px-6">
        {devices.map(({ key, label, Icon }, index) => <button key={key} ref={node => { buttons.current[index] = node }} type="button" role="tab"
          id={id + '-' + key + '-tab'} aria-controls={id + '-' + key + '-panel'} aria-selected={selected === index} tabIndex={selected === index ? 0 : -1}
          onClick={() => selectDevice(index)} onKeyDown={event => navigate(event, index)}
          className={'flex min-h-12 items-center gap-2 border-b-2 px-4 text-sm font-medium transition-colors ' + (selected === index ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink')}>
          <Icon aria-hidden="true" className="size-4" />{label}
        </button>)}
      </div>
      <div className="p-5 sm:p-6">
        {['PENDING', 'PROCESSING'].includes(performance.status) && <p role="status" className="mb-5 rounded-lg bg-canvas p-3 text-sm text-muted">{performance.status === 'PROCESSING' ? 'Analyzing homepage performance.' : performance.retryable ? 'Waiting to retry Google analysis.' : 'PageSpeed analysis queued.'}{performance.nextAttemptAt && performance.retryable ? ' Retry after ' + formatDateTime(performance.nextAttemptAt) + '.' : ''}</p>}
        {performance.errorMessage && !['PENDING', 'PROCESSING'].includes(performance.status) && <p className="mb-5 text-sm text-muted">{performance.errorMessage}</p>}
        {devices.map(({ key, label }, index) => <div key={key} role="tabpanel" id={id + '-' + key + '-panel'} aria-labelledby={id + '-' + key + '-tab'} hidden={selected !== index} tabIndex={0}>
          <DeviceResults device={performance[key]} label={label} />
        </div>)}
      </div>
    </>}
  </section>
}
