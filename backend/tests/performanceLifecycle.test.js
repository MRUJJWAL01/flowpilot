import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testMongoUri,useTestDatabase } from './helpers/database.js'
import { account,protectedGet } from './helpers/auth.js'
import { Website } from '../src/models/Website.js'
import { AuditRun } from '../src/models/AuditRun.js'
import { Subscription } from '../src/models/Subscription.js'
import { User } from '../src/models/User.js'
import { initialPerformance,processPerformance,orderedPerformanceCandidates } from '../src/services/performance/performance.service.js'
import { normalizePageSpeed } from '../src/services/performance/normalizePerformance.js'
import { PerformanceError } from '../src/services/performance/performanceErrors.js'
import { processAIAnalysis } from '../src/services/ai/ai.service.js'
import { prepareAIReport } from '../src/services/ai/aiReport.service.js'
import { pageSpeedFixture } from './fixtures/performance.js'
import { auditFixture,suggestionFixture } from './fixtures/ai-audit.js'

const url='https://example.com/'
const config={enabled:true,timeoutMs:1000,cruxApiKey:''}
function measured() { const result=pageSpeedFixture();result.lighthouseResult.fetchTime=new Date().toISOString();return normalizePageSpeed(result,url) }
function google() { return {pageSpeed:vi.fn(async()=>measured()),crux:vi.fn()} }
async function setup(plan='FREE') {
  const user=await account()
  if(plan!=='FREE') await Subscription.create({userId:user.user.id,plan,status:'ACTIVE',currentPeriodEnd:new Date(Date.now()+86400000)})
  const site=await Website.create({userId:user.user.id,name:'Measured site',url,originalUrl:url,status:'ACTIVE',auditIntervalMinutes:1440,
    nextAuditAt:new Date(),createKey:randomUUID(),createPayloadHash:'a'.repeat(64)})
  const fixture=auditFixture();fixture.report.websiteUrl=url
  const run=await AuditRun.create({...fixture,userId:user.user.id,websiteId:site._id,runKey:randomUUID(),trigger:'MANUAL',performance:initialPerformance(url)})
  return {user,site,run}
}
describe.skipIf(!testMongoUri)('durable independent Google analysis',()=>{
  useTestDatabase()
  beforeEach(async()=>{await AuditRun.createIndexes();await AuditRun.deleteMany({})})
  it('atomically claims one analysis and stores mobile/desktop results without changing basic scores',async()=>{
    const {user,site,run}=await setup(),provider=google()
    await Promise.all([processPerformance(run._id,{provider,config}),processPerformance(run._id,{provider,config})])
    expect(provider.pageSpeed).toHaveBeenCalledTimes(2)
    const saved=await AuditRun.findById(run._id).select('+performance.executionToken +performance.leaseExpiresAt').lean()
    expect(saved.status).toBe('COMPLETED');expect(saved.overallScore).toBe(80)
    expect(saved.performance).toMatchObject({status:'COMPLETED',attemptCount:1,mobile:{status:'AVAILABLE'},desktop:{status:'AVAILABLE'}})
    expect(saved.performance.executionToken).toBeUndefined()
    const response=await protectedGet('/api/v1/websites/'+site._id+'/audits/'+run._id,user.accessToken)
    expect(response.status).toBe(200);expect(response.body.data.audit.performance.mobile.scores.performance).toBe(74)
    expect(JSON.stringify(response.body)).not.toMatch(/executionToken|leaseExpiresAt|cruxApiKey/)
    const other=await account()
    expect((await protectedGet('/api/v1/websites/'+site._id+'/audits/'+run._id,other.accessToken)).status).toBe(404)
  })
  it('retries only the failed device and honors provider backoff',async()=>{
    const {run}=await setup();let desktop=0
    const provider=google();provider.pageSpeed.mockImplementation(async(_,strategy)=>{
      if(strategy==='desktop'&&desktop++===0)throw new PerformanceError('GOOGLE_RATE_LIMITED','Rate limited.',{retryable:true,retryAfterMs:60000})
      return measured()
    })
    await processPerformance(run._id,{provider,config})
    const first=await AuditRun.findById(run._id).lean()
    expect(first).toMatchObject({status:'COMPLETED',performance:{status:'PENDING',attemptCount:1,mobile:{status:'AVAILABLE'},desktop:{status:'FAILED'}}})
    expect(first.performance.nextAttemptAt.getTime()-Date.now()).toBeGreaterThan(59000)
    await processPerformance(run._id,{provider,config});expect(provider.pageSpeed).toHaveBeenCalledTimes(2)
    await AuditRun.updateOne({_id:run._id},{$set:{'performance.nextAttemptAt':new Date(0)}})
    await processPerformance(run._id,{provider,config})
    const saved=await AuditRun.findById(run._id).lean()
    expect(saved.performance.status).toBe('COMPLETED');expect(saved.performance.mobile.fetchedAt).toEqual(first.performance.mobile.fetchedAt)
    expect(provider.pageSpeed).toHaveBeenCalledTimes(3)
  })
  it('stops after three attempts while retaining the successful crawl report',async()=>{
    const {run}=await setup(),provider=google()
    provider.pageSpeed.mockRejectedValue(new PerformanceError('GOOGLE_UNAVAILABLE','Unavailable.',{retryable:true}))
    for(let index=0;index<3;index++) {
      await processPerformance(run._id,{provider,config})
      await AuditRun.updateOne({_id:run._id},{$set:{'performance.nextAttemptAt':new Date(0)}})
    }
    await processPerformance(run._id,{provider,config})
    expect(provider.pageSpeed).toHaveBeenCalledTimes(6)
    expect((await AuditRun.findById(run._id)).toObject()).toMatchObject({status:'COMPLETED',overallScore:80,performance:{status:'FAILED',attemptCount:3}})
    expect(await AuditRun.countDocuments()).toBe(1)
  })
  it('retains partial lab results when a permanent provider failure occurs',async()=>{
    const {run}=await setup(),provider=google()
    provider.pageSpeed.mockImplementation(async(_,strategy)=>{if(strategy==='desktop')throw new PerformanceError('GOOGLE_ACCESS_DENIED','Unavailable.');return measured()})
    await processPerformance(run._id,{provider,config})
    expect((await AuditRun.findById(run._id)).performance).toMatchObject({status:'PARTIAL',mobile:{status:'AVAILABLE'},desktop:{status:'FAILED'}})
  })
  it('uses CrUX page/origin fallback and does not turn insufficient traffic into fake metrics',async()=>{
    const {run}=await setup(),provider=google()
    provider.pageSpeed.mockImplementation(async()=>{const value=measured();value.fieldData=[];return value})
    provider.crux.mockRejectedValue(new PerformanceError('CRUX_INSUFFICIENT_DATA','Insufficient data.'))
    await processPerformance(run._id,{provider,config:{...config,cruxApiKey:'test-only'}})
    const saved=await AuditRun.findById(run._id).lean()
    expect(saved.performance.status).toBe('COMPLETED');expect(provider.crux).toHaveBeenCalledTimes(4)
    expect(saved.performance.mobile.fieldData).toHaveLength(2)
    expect(saved.performance.mobile.fieldData.every(record=>record.status==='INSUFFICIENT_DATA'&&record.metrics.length===0)).toBe(true)
  })
  it('reuses recent results for the same owner/site/URL without refreshing their measurement time',async()=>{
    const {run}=await setup('BUSINESS'),provider=google()
    await processPerformance(run._id,{provider,config})
    const first=await AuditRun.findById(run._id).lean()
    const next=await AuditRun.create({...auditFixture(),userId:run.userId,websiteId:run.websiteId,runKey:randomUUID(),trigger:'SCHEDULED',performance:initialPerformance(url)})
    await processPerformance(next._id,{provider,config})
    expect(provider.pageSpeed).toHaveBeenCalledTimes(2)
    const saved=await AuditRun.findById(next._id).lean()
    expect(saved.performance.mobile.reused).toBe(true)
    expect(String(saved.performance.mobile.sourceAuditId)).toBe(String(run._id))
    expect(saved.performance.mobile.measuredAt).toEqual(first.performance.mobile.measuredAt)
  })
  it('does not extend cache freshness through a newly completed cache wrapper',async()=>{
    const {run}=await setup('BUSINESS'),provider=google()
    await processPerformance(run._id,{provider,config})
    const stale=new Date(Date.now()-7200000)
    await AuditRun.updateOne({_id:run._id},{$set:{'performance.mobile.measuredAt':stale,'performance.desktop.measuredAt':stale}})
    const next=await AuditRun.create({...auditFixture(),userId:run.userId,websiteId:run.websiteId,runKey:randomUUID(),trigger:'SCHEDULED',performance:initialPerformance(url)})
    await processPerformance(next._id,{provider,config})
    expect(provider.pageSpeed).toHaveBeenCalledTimes(4)
  })
  it.each(['PAUSED','DELETED','DISABLED','URL_CHANGED'])('does not dispatch %s websites or accounts',async(state)=>{
    const {user,site,run}=await setup(),provider=google()
    if(state==='DISABLED')await User.updateOne({_id:user.user.id},{$set:{status:'DISABLED'}})
    else await Website.updateOne({_id:site._id},{$set:state==='URL_CHANGED'?{url:'https://example.org/'}:{status:state}})
    await processPerformance(run._id,{provider,config})
    expect(provider.pageSpeed).not.toHaveBeenCalled();expect((await AuditRun.findById(run._id)).performance.status).toBe('FAILED')
  })
  it('recovers expired claims and fences a late obsolete worker',async()=>{
    const {run}=await setup();let release
    const old=google();old.pageSpeed.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const waiting=processPerformance(run._id,{provider:old,config})
    await vi.waitFor(()=>expect(release).toBeTypeOf('function'))
    await AuditRun.updateOne({_id:run._id},{$set:{'performance.leaseExpiresAt':new Date(0)}})
    const replacement=google();replacement.pageSpeed.mockImplementation(async()=>({...measured(),scores:{performance:91}}))
    await processPerformance(run._id,{provider:replacement,config})
    release(measured());await waiting
    const saved=await AuditRun.findById(run._id).lean()
    expect(saved.performance.status).toBe('COMPLETED');expect(saved.performance.mobile.scores.performance).toBe(91)
    expect(saved.performance.attemptCount).toBe(2);expect(old.pageSpeed).toHaveBeenCalledTimes(1)
  })
  it('applies current Business priority and finalizes exhausted crashed phases',async()=>{
    await setup();const business=await setup('BUSINESS')
    expect(String((await orderedPerformanceCandidates())[0]._id)).toBe(String(business.run._id))
    await AuditRun.updateOne({_id:business.run._id},{$set:{'performance.status':'PROCESSING','performance.attemptCount':3,'performance.leaseExpiresAt':new Date(0)}})
    await orderedPerformanceCandidates()
    expect((await AuditRun.findById(business.run._id)).performance.errorCode).toBe('PERFORMANCE_ATTEMPTS_EXHAUSTED')
  })
  it('waits for performance before AI and sends only structured grounded Google observations',async()=>{
    const {run}=await setup('PRO'),provider=google()
    const generate=vi.fn(async saved=>{
      const input=prepareAIReport(saved)
      expect(input.performance.mobile.source).toBe('LIGHTHOUSE_LAB')
      expect(input.findings.some(finding=>finding.findingCode.startsWith('PSI_MOBILE_'))).toBe(true)
      expect(JSON.stringify(input)).not.toMatch(/executionToken|leaseExpiresAt|apiKey/)
      return {...suggestionFixture(),provider:'openrouter',model:'test:free'}
    })
    await processAIAnalysis(run._id,{generate});expect(generate).not.toHaveBeenCalled()
    await processPerformance(run._id,{provider,config})
    await processAIAnalysis(run._id,{generate});expect(generate).toHaveBeenCalledTimes(1)
  })
  it('supports disabled analysis and leaves legacy reports unchanged',async()=>{
    const {run}=await setup(),provider=google()
    await processPerformance(run._id,{provider,config:{...config,enabled:false}})
    expect((await AuditRun.findById(run._id)).performance.status).toBe('DISABLED');expect(provider.pageSpeed).not.toHaveBeenCalled()
    await AuditRun.updateOne({_id:run._id},{$unset:{performance:''}})
    await processPerformance(run._id,{provider,config})
    expect((await AuditRun.findById(run._id)).performance).toBeUndefined()
  })
})
