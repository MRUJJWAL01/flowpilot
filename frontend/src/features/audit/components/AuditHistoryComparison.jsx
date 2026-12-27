import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { auditApi } from '../audit.api.js'
import { auditComparison } from '../auditComparison.js'
import { formatDateTime } from '../../../utils/formatters.js'
import Button from '../../../components/ui/Button.jsx'
const value=(number,unit)=>Number.isFinite(number)?number.toLocaleString(undefined,{maximumFractionDigits:3})+(unit==='ms'?' ms':unit==='points'?' / 100':''):'Not available'
function Change({row}) {
  if(row.reused)return 'Reused measurement'
  if(row.delta===null)return 'Not comparable'
  if(row.delta===0)return 'No change'
  const improved=row.higherBetter?row.delta>0:row.delta<0
  return (improved?'Improved ':'Declined ')+Math.abs(row.delta).toLocaleString(undefined,{maximumFractionDigits:3})+(row.unit==='ms'?' ms':row.unit==='points'?' points':'')
}
export default function AuditHistoryComparison({history,websiteId,userId,latest}) {
  const [open,setOpen]=useState(false)
  const completed=history.filter(report=>report.status==='COMPLETED').slice(0,20)
  const queries=useQueries({queries:completed.map(report=>({queryKey:['audits',userId,websiteId,report.id],enabled:open,
    queryFn:({signal})=>auditApi.details(websiteId,report.id,signal),staleTime:30000,
    ...(report.id===latest?.id?{initialData:latest}:{}),
    refetchInterval:query=>open&&!query.state.error&&['PENDING','PROCESSING'].includes(query.state.data?.performance?.status)?3000:false}))})
  if(completed.length<2)return completed.length===1?<p className="text-sm text-muted">Complete another audit to compare scores.</p>:null
  const {reports,health,rows}=auditComparison(queries.map(query=>query.data).filter(Boolean))
  const pending=queries.some(query=>query.isPending)
  const errors=queries.some(query=>query.isError)
  return <details className="space-y-4" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer py-2 text-sm font-semibold">Compare audits</summary>
    {open&&<>
      {pending&&<p role="status" className="text-sm text-muted">Loading saved comparisons.</p>}
      {errors&&<div role="alert" className="flex flex-wrap items-center gap-3 text-sm"><p>Some reports could not load.</p><Button variant="outline" size="small" onClick={()=>queries.forEach(query=>{if(query.isError)void query.refetch()})}>Retry</Button></div>}
      {!pending&&reports.length>1&&<>
        <div className="relative overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[580px] text-left text-sm">
          <caption className="sr-only">Compatible saved audit measurements on this history page</caption>
          <thead className="bg-canvas text-muted"><tr>{['Measurement','Previous','Latest','Change'].map(label=><th key={label} scope="col" className="px-4 py-3 font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">{rows.map(row=><tr key={row.id || row.label}>
            <th scope="row" className="max-w-xs px-4 py-3 font-medium">{row.label}</th>
            <td className="px-4 py-3">{value(row.previous,row.unit)}{row.previousAt&&<span className="mt-1 block text-xs text-muted">{formatDateTime(row.previousAt)}</span>}{row.previousWindow&&<span className="block text-xs text-muted">{row.previousWindow.map(formatDateTime).join(' to ')}</span>}</td>
            <td className="px-4 py-3">{value(row.current,row.unit)}{row.currentAt&&<span className="mt-1 block text-xs text-muted">{formatDateTime(row.currentAt)}</span>}{row.window&&<span className="block text-xs text-muted">{row.window.map(formatDateTime).join(' to ')}</span>}</td>
            <td className="px-4 py-3"><Change row={row}/></td>
          </tr>)}</tbody>
        </table></div>
        {health.length>=2&&<figure className="space-y-2"><figcaption className="text-sm font-semibold">Recent score trend</figcaption>
          <svg viewBox="0 0 600 120" role="img" aria-label={health.map(report=>formatDateTime(report.report.auditDate)+': '+report.overallScore).join('; ')} className="h-32 w-full text-primary">
            <line x1="10" y1="110" x2="590" y2="110" stroke="currentColor" opacity="0.2"/>
            <polyline fill="none" stroke="currentColor" strokeWidth="2" points={health.map((report,index)=>(10+index*580/(health.length-1))+','+(110-report.overallScore)).join(' ')}/>
          </svg></figure>}
        <p className="text-xs text-muted">Saved reports on this history page. Changes require matching scoring methods, device, source, scope and units. CrUX collection windows can overlap.</p>
      </>}
    </>}
  </details>
}
