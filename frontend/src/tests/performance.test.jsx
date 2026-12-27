import { describe,expect,it } from 'vitest'
import { render,screen,within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PerformanceResults from '../features/audit/components/PerformanceResults.jsx'
import { performanceSchema } from '../features/audit/performance.schema.js'
const device={status:'AVAILABLE',sourceAuditId:null,reused:false,measuredAt:'2026-12-27T05:00:00.000Z',scores:{performance:74,seo:0,accessibility:95},
  labMetrics:[{name:'LCP',value:2700,unit:'ms'},{name:'TBT',value:110,unit:'ms'}],
  opportunities:[{id:'unused-javascript',title:'Reduce unused JavaScript',description:'Defer unused modules.',category:'PERFORMANCE',displayValue:'90 KiB potential savings'}],
  fieldData:[{source:'CRUX_API',scope:'PAGE',url:'https://example.com/',status:'AVAILABLE',assessment:'PASSED',metrics:[
    {name:'LCP',value:2400,unit:'ms',percentile:75,rating:'GOOD'},{name:'INP',value:180,unit:'ms',percentile:75,rating:'GOOD'},
    {name:'CLS',value:0.09,unit:'unitless',percentile:75,rating:'GOOD'}]}]}
const performance={status:'COMPLETED',requestedUrl:'https://example.com/',attemptCount:1,retryable:false,mobile:device,desktop:{...device,scores:{performance:88}}}
describe('PageSpeed and Core Web Vitals display',()=>{
  it('distinguishes device scores, lab observations and real-user p75 metrics', async()=>{
    render(<PerformanceResults performance={performance}/>)
    const mobile=within(screen.getByRole('region',{name:'Mobile PageSpeed'}))
    expect(mobile.getByRole('meter',{name:'Performance score'})).toHaveAttribute('aria-valuenow','74')
    expect(mobile.getByRole('meter',{name:'SEO score'})).toHaveAttribute('aria-valuenow','0')
    expect(mobile.getByText('INP (p75)')).toBeInTheDocument();expect(mobile.getByText('180 ms')).toBeInTheDocument()
    expect(mobile.getByText('TBT')).toBeInTheDocument();expect(mobile.getByText('110 ms')).toBeInTheDocument()
    expect(screen.getByText(/simulated page load/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab',{name:'Desktop'}))
    const desktop=within(screen.getByRole('region',{name:'Desktop PageSpeed'}))
    expect(desktop.getByRole('meter',{name:'Performance score'})).toHaveAttribute('aria-valuenow','88')
    expect(screen.queryByRole('region',{name:'Mobile PageSpeed'})).not.toBeInTheDocument()
  })
  it('supports keyboard device navigation and keeps the active tab associated with its panel', async()=>{
    render(<PerformanceResults performance={performance}/>)
    const mobile=screen.getByRole('tab',{name:'Mobile'}),desktop=screen.getByRole('tab',{name:'Desktop'})
    mobile.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(desktop).toHaveFocus()
    expect(desktop).toHaveAttribute('aria-selected','true')
    expect(screen.getByRole('tabpanel',{name:'Desktop'})).toHaveAttribute('id',desktop.getAttribute('aria-controls'))
    await userEvent.keyboard('{Home}')
    expect(mobile).toHaveFocus()
    expect(mobile).toHaveAttribute('aria-selected','true')
  })
  it('displays missing field data and unavailable scores without invented zeros or passing assessments',()=>{
    render(<PerformanceResults performance={{...performance,mobile:{...device,scores:{},labMetrics:[],fieldData:[]},desktop:null}}/>)
    const mobile=within(screen.getByRole('region',{name:'Mobile PageSpeed'}))
    expect(mobile.getByText('Field data not available.')).toBeInTheDocument()
    expect(mobile.queryByText('Passed')).not.toBeInTheDocument();expect(mobile.queryByRole('meter')).not.toBeInTheDocument()
  })
  it('keeps pending results visible and reports honest retry timing',()=>{
    render(<PerformanceResults performance={{...performance,status:'PENDING',retryable:true,nextAttemptAt:'2026-12-27T05:30:00.000Z'}}/>)
    expect(screen.getByRole('status')).toHaveTextContent('Waiting to retry Google analysis.')
    expect(screen.getByRole('meter',{name:'Performance score'})).toHaveAttribute('aria-valuenow','74')
  })
  it('labels page/origin scope and the official missing-INP assessment rule',()=>{
    const field={...device.fieldData[0],scope:'ORIGIN',status:'PARTIAL',metrics:device.fieldData[0].metrics.filter(item=>item.name!=='INP')}
    render(<PerformanceResults performance={{...performance,mobile:{...device,fieldData:[field]},desktop:null}}/>)
    expect(screen.getByText('Origin field data')).toBeInTheDocument()
    expect(screen.getByText('INP unavailable; assessment uses LCP and CLS.')).toBeInTheDocument()
  })
  it('supports historical/disabled reports and rejects invalid metric units at the API boundary',()=>{
    const view=render(<PerformanceResults performance={null}/>)
    expect(screen.getByText(/historical audit/)).toBeInTheDocument()
    view.rerender(<PerformanceResults performance={{...performance,status:'DISABLED'}}/>)
    expect(screen.getByText('PageSpeed analysis is disabled.')).toBeInTheDocument()
    expect(performanceSchema.safeParse(performance).success).toBe(true)
    expect(performanceSchema.safeParse({...performance,mobile:{...device,labMetrics:[{name:'INP',value:110,unit:'ms'}]}}).success).toBe(false)
  })
})
