import { randomUUID } from 'node:crypto'
import { AuditRun } from '../../models/AuditRun.js'
import { Website } from '../../models/Website.js'
import { Subscription } from '../../models/Subscription.js'
import { env } from '../../config/env.js'
import { logs, logFailure } from '../../config/logger.js'
import { ApiError } from '../../utils/ApiError.js'
import { websiteAuditPolicy } from '../audit/schedulePolicy.service.js'
import { createGoogleProvider } from '../../providers/performance/google.provider.js'
import { PerformanceError } from './performanceErrors.js'

const MAX_ATTEMPTS = 3
const CACHE_MS = 3600000
const privateFields = '+performance.executionToken +performance.leaseExpiresAt'
const terminal = new Set(['DISABLED','COMPLETED','PARTIAL','FAILED'])
export function initialPerformance(url, now = new Date()) {
  return { status: env.pagespeed.enabled ? 'PENDING' : 'DISABLED', requestedUrl: url, queuedAt: now,
    attemptCount: 0, nextAttemptAt: now, retryable: false }
}
export function performancePending(run) { return ['PENDING','PROCESSING'].includes(run.performance?.status) }
const pick = (value, keys) => Object.fromEntries(keys.filter(key => value?.[key] !== undefined).map(key => [key,value[key]]))
export function serializePerformance(value) {
  if (!value) return null
  const result = pick(value,['status','requestedUrl','queuedAt','startedAt','completedAt','attemptCount','nextAttemptAt','retryable','errorCode','errorMessage'])
  for (const strategy of ['mobile','desktop']) {
    const device = value[strategy]
    result[strategy] = device ? { ...pick(device,['status','fetchedAt','measuredAt','finalUrl','lighthouseVersion','reused','errorCode','errorMessage','retryable']),
      sourceAuditId: device.sourceAuditId ? String(device.sourceAuditId) : null,
      scores: pick(device.scores,['performance','accessibility','bestPractices','seo']),
      labMetrics: (device.labMetrics || []).map(metric => pick(metric,['name','value','unit'])),
      opportunities: (device.opportunities || []).map(item => pick(item,['id','title','description','category','score','displayValue','savingsMs','savingsBytes'])),
      fieldData: (device.fieldData || []).map(record => ({ ...pick(record,['source','scope','url','fetchedAt','status','collectionStart','collectionEnd','assessment']),
        metrics: (record.metrics || []).map(metric => pick(metric,['name','value','unit','percentile','rating'])) })) } : null
  }
  return result
}
async function allowed(run) {
  const policy = await websiteAuditPolicy(Website,run.userId,run.websiteId,{excludeRunId:run._id})
  if (policy.website.url !== run.performance.requestedUrl) throw new ApiError(409,'The website URL changed after this audit.','WEBSITE_CHANGED')
}
export async function orderedPerformanceCandidates(now = new Date(), limit = 100) {
  await AuditRun.updateMany({ status:'COMPLETED','performance.attemptCount':{$gte:MAX_ATTEMPTS},$or:[
    {'performance.status':'PENDING'},{'performance.status':'PROCESSING','performance.leaseExpiresAt':{$lte:now}}] },
    {$set:{'performance.status':'FAILED','performance.retryable':false,'performance.completedAt':now,
      'performance.errorCode':'PERFORMANCE_ATTEMPTS_EXHAUSTED','performance.errorMessage':'Google analysis could not finish within the allowed attempts.'},
    $unset:{'performance.executionToken':'','performance.leaseExpiresAt':'','performance.nextAttemptAt':''}})
  const owners = await Subscription.find({plan:'BUSINESS',status:'ACTIVE',currentPeriodEnd:{$gt:now}}).select('userId').lean()
  const business = owners.map(owner=>owner.userId)
  const filter = {status:'COMPLETED','performance.attemptCount':{$lt:MAX_ATTEMPTS},$or:[
    {'performance.status':'PENDING','performance.nextAttemptAt':{$lte:now}},
    {'performance.status':'PROCESSING','performance.leaseExpiresAt':{$lte:now}}]}
  const high = business.length ? await AuditRun.find({...filter,userId:{$in:business}}).select('_id userId createdAt').sort({createdAt:1,_id:1}).limit(limit).lean() : []
  const ordinary = high.length < limit ? await AuditRun.find({...filter,userId:{$nin:business}}).select('_id userId createdAt').sort({createdAt:1,_id:1}).limit(limit-high.length).lean() : []
  return [...high.map(run=>({...run,jobPriority:'high'})),...ordinary.map(run=>({...run,jobPriority:'normal'}))]
}
async function recentResults(run) {
  const now = Date.now()
  const previous = await AuditRun.find({_id:{$ne:run._id},userId:run.userId,websiteId:run.websiteId,status:'COMPLETED',
    'performance.requestedUrl':run.performance.requestedUrl,'performance.status':{$in:['COMPLETED','PARTIAL']},
    'performance.completedAt':{$gte:new Date(now-CACHE_MS)}}).select('performance').sort({'performance.completedAt':-1}).limit(5).lean()
  const result = {}
  for (const strategy of ['mobile','desktop']) {
    const prior = previous.find(item=>{
      const device=item.performance?.[strategy]
      const observed = new Date(device?.measuredAt || device?.fetchedAt).getTime()
      return device?.status==='AVAILABLE' && !device.retryable && observed<=now && observed>=now-CACHE_MS
    })
    if (prior) result[strategy] = {...prior.performance[strategy],reused:true,sourceAuditId:prior.performance[strategy].sourceAuditId || prior._id}
  }
  return result
}
function unavailableField(url,scope,code) {
  return {source:'CRUX_API',scope,url:scope==='PAGE'?url:new URL(url).origin+'/',fetchedAt:new Date(),
    status:code==='CRUX_INSUFFICIENT_DATA'?'INSUFFICIENT_DATA':'UNAVAILABLE',assessment:'INSUFFICIENT_DATA',metrics:[]}
}
async function collectDevice(run,strategy,previous,provider,signal,config) {
  if (previous && !previous.retryable && ['AVAILABLE','UNAVAILABLE','FAILED'].includes(previous.status)) return {result:previous,retryAfterMs:0}
  const errors=[]
  let result=previous?.status==='AVAILABLE' ? {...previous} : null
  if (!result) {
    try { result=await provider.pageSpeed(run.performance.requestedUrl,strategy,signal) }
    catch(error) {
      errors.push(error)
      result={status:'FAILED',fetchedAt:new Date(),scores:{},labMetrics:[],opportunities:[],fieldData:[]}
    }
  }
  const records=new Map((result.fieldData || []).map(record=>[record.scope,record]))
  if (config.cruxApiKey) for (const scope of ['PAGE','ORIGIN']) {
    if (records.get(scope)?.status==='AVAILABLE' || records.get(scope)?.status==='INSUFFICIENT_DATA') continue
    await allowed(run)
    try { records.set(scope,await provider.crux(run.performance.requestedUrl,strategy,scope,signal)) }
    catch(error) {
      if (error.code!=='CRUX_INSUFFICIENT_DATA') errors.push(error)
      if (!records.get(scope)?.metrics?.length) records.set(scope,unavailableField(run.performance.requestedUrl,scope,error.code))
    }
  }
  result.fieldData=[...records.values()]
  result.retryable=errors.some(error=>error instanceof PerformanceError && error.retryable)
  const error=errors.find(error=>error.retryable)||errors[0]
  if (error) Object.assign(result,{errorCode:error instanceof PerformanceError?error.code:'GOOGLE_ANALYSIS_FAILED',
    errorMessage:error instanceof PerformanceError?error.message:'Google analysis could not be completed.'})
  else if (result.status==='AVAILABLE') { delete result.errorCode;delete result.errorMessage }
  return {result,retryAfterMs:Math.max(0,...errors.map(error=>error.retryAfterMs || 0))}
}
export async function processPerformance(auditId,{provider,signal,config=env.pagespeed}={}) {
  const observed=await AuditRun.findOne({_id:auditId,status:'COMPLETED'}).select(privateFields).lean()
  if (!observed?.performance || terminal.has(observed.performance.status)) return
  const now=new Date()
  const claimable={$or:[{'performance.status':'PENDING','performance.nextAttemptAt':{$lte:now}},
    {'performance.status':'PROCESSING','performance.leaseExpiresAt':{$lte:now}}]}
  try { await allowed(observed) } catch(error) {
    await AuditRun.updateOne({_id:auditId,...claimable},{$set:{'performance.status':'FAILED','performance.retryable':false,
      'performance.completedAt':now,'performance.errorCode':error instanceof ApiError?error.code:'PERFORMANCE_ACCESS_FAILED',
      'performance.errorMessage':'Google analysis is unavailable for the current website status or plan.'},
    $unset:{'performance.executionToken':'','performance.leaseExpiresAt':'','performance.nextAttemptAt':''}})
    logs.error({code:error.code || 'PERFORMANCE_ACCESS_FAILED'},'Ineligible Google analysis stopped');return
  }
  if (!config.enabled) {
    await AuditRun.updateOne({_id:auditId,...claimable},{$set:{'performance.status':'DISABLED','performance.retryable':false,'performance.completedAt':now},
      $unset:{'performance.executionToken':'','performance.leaseExpiresAt':'','performance.nextAttemptAt':''}})
    logs.info('Google analysis disabled for the current process');return
  }
  const claimed=await AuditRun.findOneAndUpdate({_id:auditId,status:'COMPLETED','performance.attemptCount':{$lt:MAX_ATTEMPTS},...claimable},
    {$set:{'performance.status':'PROCESSING','performance.startedAt':now,'performance.executionToken':randomUUID(),
      'performance.leaseExpiresAt':new Date(now.getTime()+config.timeoutMs*2+60000)},$inc:{'performance.attemptCount':1}},
    {returnDocument:'after',runValidators:true}).select(privateFields).lean()
  if (!claimed) return
  const filter=()=>({_id:auditId,status:'COMPLETED','performance.status':'PROCESSING','performance.executionToken':claimed.performance.executionToken,
    'performance.leaseExpiresAt':{$gt:new Date()}})
  const working={...claimed.performance}
  let delay=0
  try {
    const cache=await recentResults(claimed)
    const google=provider || createGoogleProvider(config)
    for (const strategy of ['mobile','desktop']) {
      signal?.throwIfAborted()
      await allowed(claimed)
      const {result,retryAfterMs}=await collectDevice(claimed,strategy,working[strategy] || cache[strategy],google,signal,config)
      await allowed(claimed)
      working[strategy]=result;delay=Math.max(delay,retryAfterMs)
      const saved=await AuditRun.updateOne(filter(),{$set:{['performance.'+strategy]:result}},{runValidators:true})
      if (!saved.modifiedCount && !saved.matchedCount) throw new PerformanceError('PERFORMANCE_LEASE_LOST','This Google analysis has been superseded.')
    }
    await allowed(claimed)
    const devices=[working.mobile,working.desktop]
    const retryable=devices.some(device=>device?.retryable) && claimed.performance.attemptCount<MAX_ATTEMPTS
    const available=devices.some(device=>device?.status==='AVAILABLE' || device?.fieldData?.some(record=>record.metrics?.length))
    const complete=devices.every(device=>device?.status==='AVAILABLE' && !device.errorCode)
    const status=retryable?'PENDING':complete?'COMPLETED':available?'PARTIAL':'FAILED'
    const error=devices.find(device=>device?.errorCode)
    await AuditRun.updateOne(filter(),{$set:{'performance.status':status,'performance.retryable':retryable,
      ...(error?{'performance.errorCode':error.errorCode,'performance.errorMessage':error.errorMessage}:{}),
      ...(retryable?{'performance.nextAttemptAt':new Date(Date.now()+Math.max(delay,30000*2**(claimed.performance.attemptCount-1)))}:{'performance.completedAt':new Date()})},
    $unset:{'performance.executionToken':'','performance.leaseExpiresAt':'',...(!retryable?{'performance.nextAttemptAt':''}:{}),
      ...(!error?{'performance.errorCode':'','performance.errorMessage':''}:{})}},{runValidators:true})
    logs.info({auditId:String(auditId),status},'Google analysis saved independently of the completed audit')
  } catch(error) {
    const retryable=!(error instanceof ApiError) && (error instanceof PerformanceError ? error.retryable : true) && claimed.performance.attemptCount<MAX_ATTEMPTS
    await AuditRun.updateOne(filter(),{$set:{'performance.status':retryable?'PENDING':'FAILED','performance.retryable':retryable,
      'performance.errorCode':error instanceof PerformanceError || error instanceof ApiError?error.code:'PERFORMANCE_INTERRUPTED',
      'performance.errorMessage':'Google analysis could not finish; the website audit remains available.',
      ...(retryable?{'performance.nextAttemptAt':new Date(Date.now()+30000*2**(claimed.performance.attemptCount-1))}:{'performance.completedAt':new Date()})},
    $unset:{'performance.executionToken':'','performance.leaseExpiresAt':'',...(!retryable?{'performance.nextAttemptAt':''}:{})}},{runValidators:true})
    logFailure('Google analysis failed; the basic audit remains completed',error)
  }
}
