import { formatDateTime } from '../../../utils/formatters.js'
const labels={LCP:'LCP',CLS:'CLS',FCP:'FCP',SPEED_INDEX:'Speed Index',TBT:'TBT',TTFB:'TTFB'}
const ratings={GOOD:'Good',NEEDS_IMPROVEMENT:'Needs improvement',POOR:'Poor'}
const assessment={PASSED:'Passed',FAILED:'Failed',INSUFFICIENT_DATA:'Insufficient data'}
const format=(value,unit)=>Number.isFinite(value)?value.toLocaleString(undefined,{maximumFractionDigits:3})+(unit==='ms'?' ms':''):'Not available'
function FieldData({record}) {
  return <div className="space-y-2">
    <div className="flex flex-wrap justify-between gap-2 text-sm"><h5 className="font-medium">{record.scope==='PAGE'?'Page':'Origin'} field data</h5><span>{assessment[record.assessment]}</span></div>
    <p className="break-all text-xs text-muted">{record.url}</p>
    {record.metrics.length ? <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">{['LCP','INP','CLS'].map(name=>{
      const metric=record.metrics.find(item=>item.name===name)
      return <div key={name}><dt className="text-muted">{name} (p75)</dt><dd>{metric?format(metric.value,metric.unit):'Not available'}</dd>{metric&&<dd className="text-xs text-muted">{ratings[metric.rating]}{metric.rating==='POOR'?' - High priority':metric.rating==='NEEDS_IMPROVEMENT'?' - Medium priority':''}</dd>}</div>
    })}</dl>:<p className="text-sm text-muted">{record.status==='INSUFFICIENT_DATA'?'Insufficient real-user data.':'Field data not available.'}</p>}
    {record.assessment==='PASSED'&&!record.metrics.some(metric=>metric.name==='INP')&&<p className="text-xs text-muted">INP unavailable; assessment uses LCP and CLS.</p>}
    <p className="text-xs text-muted">{record.source==='CRUX_API'?'CrUX API':'CrUX via PageSpeed'}{record.collectionStart&&record.collectionEnd?' - '+formatDateTime(record.collectionStart)+' to '+formatDateTime(record.collectionEnd):''}</p>
  </div>
}
function DeviceResults({device,label}) {
  return <section aria-label={label+' PageSpeed'} className="min-w-0 space-y-4">
    <h4 className="text-sm font-semibold">{label}</h4>
    {!device?<p className="text-sm text-muted">Not available yet.</p>:<>
      <div className="flex flex-wrap justify-between gap-2 text-sm"><span>Lighthouse lab performance</span><strong>{Number.isFinite(device.scores.performance)?device.scores.performance+' / 100':'Not available'}</strong></div>
      {device.measuredAt&&<p className="text-xs text-muted">Measured {formatDateTime(device.measuredAt)}{device.reused?' - Reused result':''}</p>}
      {!device.measuredAt&&device.fetchedAt&&<p className="text-xs text-muted">Retrieved {formatDateTime(device.fetchedAt)}</p>}
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">{[['seo','SEO'],['accessibility','Accessibility'],['bestPractices','Best practices']].map(([key,name])=><div key={key}><dt className="text-muted">{name}</dt><dd>{Number.isFinite(device.scores[key])?device.scores[key]+' / 100':'Not available'}</dd></div>)}</dl>
      {!!device.labMetrics.length&&<dl className="grid grid-cols-2 gap-3 text-sm">{device.labMetrics.map(metric=><div key={metric.name}><dt className="text-muted">{labels[metric.name]}</dt><dd>{format(metric.value,metric.unit)}</dd></div>)}</dl>}
      {device.errorMessage&&<p role="status" className="text-sm text-muted">{device.errorMessage}</p>}
      <div className="space-y-4 border-t border-border pt-4"><h4 className="text-sm font-semibold">Core Web Vitals - Real users</h4>
        {device.fieldData.length?device.fieldData.map(record=><FieldData key={record.scope} record={record}/>):<p className="text-sm text-muted">Field data not available.</p>}
      </div>
      {!!device.opportunities.length&&<details className="text-sm"><summary className="cursor-pointer py-2">Optimization findings ({device.opportunities.length})</summary>
        <ul className="divide-y divide-border">{device.opportunities.slice().sort((a,b)=>(a.score ?? 1)-(b.score ?? 1)).map(item=><li key={item.id} className="space-y-1 py-3"><h5 className="font-medium">{item.title}</h5><p className="text-xs text-muted">Medium priority</p>{item.description&&<p className="break-words text-muted">{item.description}</p>}{item.displayValue&&<p className="text-xs text-muted">{item.displayValue}</p>}</li>)}</ul>
      </details>}
    </>}
  </section>
}
export default function PerformanceResults({performance}) {
  if (!performance) return <p className="text-sm text-muted">PageSpeed data is not available for this historical audit.</p>
  return <section aria-label="PageSpeed and Core Web Vitals" className="space-y-4 border-t border-border pt-5">
    <h3 className="text-base font-semibold">PageSpeed and Core Web Vitals</h3>
    {performance.status==='DISABLED'?<p className="text-sm text-muted">PageSpeed analysis is disabled.</p>:<>
      {['PENDING','PROCESSING'].includes(performance.status)&&<p role="status" className="text-sm text-muted">{performance.status==='PROCESSING'?'Analyzing homepage performance.':performance.retryable?'Waiting to retry Google analysis.':'PageSpeed analysis queued.'}{performance.nextAttemptAt&&performance.retryable?' Retry after '+formatDateTime(performance.nextAttemptAt)+'.':''}</p>}
      {performance.errorMessage&&!['PENDING','PROCESSING'].includes(performance.status)&&<p className="text-sm text-muted">{performance.errorMessage}</p>}
      <p className="text-xs text-muted">Lighthouse uses a simulated page load; its scores are separate from FlowPilot health. Core Web Vitals use real-user field data.</p>
      <div className="grid gap-6 lg:grid-cols-2"><DeviceResults device={performance.mobile} label="Mobile"/><DeviceResults device={performance.desktop} label="Desktop"/></div>
    </>}
  </section>
}
