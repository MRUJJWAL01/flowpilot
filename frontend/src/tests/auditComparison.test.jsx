import { describe,expect,it,vi,afterEach } from 'vitest'
import { render,screen,waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient,QueryClientProvider } from '@tanstack/react-query'
import { auditComparison } from '../features/audit/auditComparison.js'
import AuditHistoryComparison from '../features/audit/components/AuditHistoryComparison.jsx'
import { auditApi } from '../features/audit/audit.api.js'
const url='https://example.com/'
function report(id,day,score,version='html-v2') {
  const date='2026-12-'+day+'T10:00:00.000Z'
  return {id,status:'COMPLETED',overallScore:score,createdAt:date,report:{websiteUrl:url,auditDate:date,scoringVersion:version},performance:{requestedUrl:url,
    mobile:{status:'AVAILABLE',measuredAt:date,fetchedAt:date,lighthouseVersion:'13.0.0',scores:{performance:score},fieldData:[{source:'CRUX_API',scope:'PAGE',url,fetchedAt:date,
      metrics:[{name:'LCP',unit:'ms',percentile:75,value:3000-score}]}]}}}
}
function mount(history) {const client=new QueryClient({defaultOptions:{queries:{retry:false}}});return render(<QueryClientProvider client={client}><AuditHistoryComparison history={history} websiteId="site" userId="owner" latest={history[0]}/></QueryClientProvider>)}
afterEach(()=>vi.restoreAllMocks())
describe('compatible persisted audit comparisons',()=>{
  it('compares real scores and field values with correct directions and original dates',()=>{
    const old=report('old',25,60),latest=report('new',27,80)
    const data=auditComparison([latest,old,{...report('failed',26,99),status:'FAILED'}])
    expect(data.health.map(item=>item.overallScore)).toEqual([60,80])
    expect(data.rows[0]).toMatchObject({previous:60,current:80,delta:20,higherBetter:true})
    expect(data.rows.find(row=>row.unit==='ms')).toMatchObject({previous:2940,current:2920,delta:-20,higherBetter:false,previousAt:old.createdAt})
  })
  it('never joins health scores across scoring versions or changed URLs',()=>{
    const old=report('old',25,60,'html-v1'),latest=report('new',27,80)
    expect(auditComparison([old,latest]).health).toHaveLength(1)
    expect(auditComparison([old,latest]).rows[0].delta).toBeNull()
    old.report.scoringVersion='html-v2';old.report.websiteUrl='https://example.org/'
    expect(auditComparison([old,latest]).rows[0].delta).toBeNull()
  })
  it('requires matching Lighthouse version/device/URL and preserves a true zero',()=>{
    const old=report('old',25,0),latest=report('new',27,80)
    expect(auditComparison([old,latest]).rows[1]).toMatchObject({previous:0,delta:80})
    old.performance.mobile.lighthouseVersion='12.0.0'
    expect(auditComparison([old,latest]).rows[1].delta).toBeNull()
    old.performance.mobile.lighthouseVersion='13.0.0';old.performance.requestedUrl='https://example.org/'
    expect(auditComparison([old,latest]).rows[1].delta).toBeNull()
  })
  it('does not compare field data across sources, scopes, units or percentiles',()=>{
    for(const [key,value] of [['source','PAGESPEED_CRUX'],['scope','ORIGIN']]) {
      const old=report('old',25,60),latest=report('new',27,80);old.performance.mobile.fieldData[0][key]=value
      expect(auditComparison([old,latest]).rows.at(-1).delta).toBeNull()
    }
    for(const [key,value] of [['unit','unitless'],['percentile',50]]) {
      const old=report('old',25,60),latest=report('new',27,80);old.performance.mobile.fieldData[0].metrics[0][key]=value
      expect(auditComparison([old,latest]).rows.at(-1).delta).toBeNull()
    }
  })
  it('marks repeated cached measurements and never fabricates missing data',()=>{
    const old=report('old',25,60),latest=report('new',27,80)
    latest.performance.mobile.measuredAt=old.performance.mobile.measuredAt
    expect(auditComparison([old,latest]).rows[1].reused).toBe(true)
    delete latest.performance
    expect(auditComparison([old,latest]).rows[1]).toMatchObject({previous:60,current:undefined,delta:null})
    expect(auditComparison([old,latest]).rows[2]).toMatchObject({previous:2940,current:undefined,delta:null})
    expect(auditComparison([])).toEqual({reports:[],health:[],rows:[]})
  })
  it('handles one completed audit without fetching unnecessary history details',()=>{
    const request=vi.spyOn(auditApi,'details')
    mount([report('new',27,80)])
    expect(screen.getByText('Complete another audit to compare scores.')).toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
  })
  it('loads owner-scoped saved reports on expansion and shows accessible comparison/trend',async()=>{
    const old=report('old',25,60),latest=report('new',27,80)
    const request=vi.spyOn(auditApi,'details').mockImplementation(async(_,id)=>id==='old'?old:latest)
    mount([latest,old]);expect(request).not.toHaveBeenCalled()
    await userEvent.click(screen.getByText('Compare audits'))
    await waitFor(()=>expect(screen.getByRole('table')).toBeInTheDocument())
    expect(request).toHaveBeenCalledWith('site','old',expect.any(AbortSignal))
    expect(screen.getAllByText('Improved 20 points')).toHaveLength(2)
    expect(screen.getByText('Improved 20 ms')).toBeInTheDocument()
    expect(screen.getByRole('img')).toHaveAccessibleName(/60.*80/)
  })
})
