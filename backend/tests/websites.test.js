import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testMongoUri, useTestDatabase } from './helpers/database.js'
import { account, mutation, protectedGet } from './helpers/auth.js'
import { Website } from '../src/models/Website.js'
import { AuditRun } from '../src/models/AuditRun.js'
import { Subscription } from '../src/models/Subscription.js'
import { createWebsite, changeWebsiteStatus, updateWebsite } from '../src/services/websites/website.service.js'
import { validatePublicWebsite } from '../src/services/websites/safeHttp.service.js'
import { discoverDueAudits, enqueueWebsiteAudit } from '../src/services/audit/auditQueue.service.js'
import { createAuditWorker } from '../src/services/audit/auditWorker.service.js'
import { reconcileWebsiteEntitlements } from '../src/services/billing/websiteEntitlements.service.js'
import { readFileSync } from 'node:fs'
vi.mock('../src/services/websites/safeHttp.service.js',async(original)=>({...await original(),validatePublicWebsite:vi.fn()}))
describe.skipIf(!testMongoUri)('website persistence and worker integration',()=>{
  useTestDatabase()
  beforeEach(async()=>{
    await Promise.all([Website.createIndexes(),AuditRun.createIndexes()])
    await Promise.all([Website.deleteMany({}),AuditRun.deleteMany({})])
    validatePublicWebsite.mockImplementation(async(url)=>({url,finalUrl:url,validatedAt:new Date()}))
  })
  const input=(url='https://example.com/')=>({name:'Example',url,auditIntervalMinutes:1440})
  it('enforces HTTP authentication, strict inputs, keys and ownership',async()=>{
    const user=await account(),other=await account()
    expect((await protectedGet('/api/v1/websites','invalid')).status).toBe(401)
    expect((await mutation('post','/api/v1/websites',{token:user.accessToken}).send(input())).status).toBe(400)
    const result=await mutation('post','/api/v1/websites',{token:user.accessToken}).set('Idempotency-Key','http-create').send(input())
    expect(result.status).toBe(202)
    const id=result.body.data.websiteId
    expect((await protectedGet('/api/v1/websites/'+id,other.accessToken)).status).toBe(404)
    const list=await protectedGet('/api/v1/websites',user.accessToken)
    expect(list.body.data.websites).toHaveLength(1)
    const runPath='/api/v1/websites/'+id+'/audits/run'
    const queued=await mutation('post',runPath,{token:user.accessToken}).set('Idempotency-Key','manual-http').send({})
    const replayed=await mutation('post',runPath,{token:user.accessToken}).set('Idempotency-Key','manual-http').send({})
    expect(queued.status).toBe(202)
    expect(replayed.body.data).toEqual(queued.body.data)
    expect((await mutation('post',runPath,{token:user.accessToken}).set('Idempotency-Key','overlap').send({})).status).toBe(409)
    expect(JSON.stringify(list.body)).not.toMatch(/createKey|createPayloadHash/)
    expect((await mutation('patch','/api/v1/websites/'+id,{token:user.accessToken}).send({name:'Renamed'})).status).toBe(200)
    expect((await mutation('patch','/api/v1/websites/'+id+'/status',{token:other.accessToken}).send({status:'PAUSED'})).status).toBe(404)
  })
  it('replays durable creation receipts after archive and rejects conflicting reuse',async()=>{
    const {user}=await account()
    const first=await createWebsite(user.id,input(),'stable')
    await updateWebsite(user.id,first.websiteId,{name:'Updated'})
    await changeWebsiteStatus(user.id,first.websiteId,'DELETED')
    expect(await createWebsite(user.id,input(),'stable')).toEqual(first)
    await expect(createWebsite(user.id,{...input(),name:'Other'},'stable')).rejects.toMatchObject({code:'IDEMPOTENCY_CONFLICT'})
    expect(await Website.countDocuments({})).toBe(1)
  })
  it('enforces capacity atomically under concurrent creation and owner-scoped duplicate URLs',async()=>{
    const {user}=await account()
    const results=await Promise.allSettled([createWebsite(user.id,input(),'one'),createWebsite(user.id,input('https://example.org/'),'two')])
    expect(results.filter(result=>result.status==='fulfilled')).toHaveLength(1)
    expect(await Website.countDocuments({status:'ACTIVE'})).toBe(1)
    await Website.updateMany({userId:user.id},{$set:{status:'PAUSED'}})
    const site=await Website.findOne({userId:user.id}).lean()
    await expect(createWebsite(user.id,input(site.url),'duplicate')).rejects.toMatchObject({code:'WEBSITE_DUPLICATE'})
    const other=await account()
    expect((await createWebsite(other.user.id,input(site.url),'other')).accepted).toBe(true)
  })
  it('rejects unsafe URLs and Free frequency bypasses',async()=>{
    const {user}=await account()
    await expect(createWebsite(user.id,input('http://127.0.0.1'),'unsafe')).rejects.toMatchObject({statusCode:400})
    await expect(createWebsite(user.id,{...input(),auditIntervalMinutes:60},'fast')).rejects.toMatchObject({code:'PLAN_AUDIT_INTERVAL_LIMIT'})
    expect(await Website.countDocuments({})).toBe(0)
  })
  it('discovers and executes a real persistent run then protects resume/manual frequency',async()=>{
    const {user}=await account()
    const {websiteId}=await createWebsite(user.id,input(),'initial')
    expect((await discoverDueAudits(Website)).queued).toBe(1)
    expect((await discoverDueAudits(Website)).queued).toBe(0)
    const html=readFileSync(new URL('./fixtures/audit-good.html',import.meta.url))
    const request=vi.fn(async(url)=>({url,statusCode:url.endsWith('/robots.txt')?404:200,
      headers:{'content-type':url.endsWith('/sitemap.xml')?'application/xml':'text/html'},body:html}))
    const worker=createAuditWorker({Website,request})
    await worker.tick();await worker.stop()
    expect((await AuditRun.findOne({websiteId})).status).toBe('COMPLETED')
    expect((await Website.findById(websiteId)).lastAuditAt).toBeInstanceOf(Date)
    await changeWebsiteStatus(user.id,websiteId,'PAUSED');await changeWebsiteStatus(user.id,websiteId,'ACTIVE')
    await expect(enqueueWebsiteAudit(Website,user.id,websiteId,'early')).rejects.toMatchObject({code:'AUDIT_FREQUENCY_LIMIT'})
  })
  it('enforces Pro capacity and permits Business fifteen-minute schedules',async()=>{
    const {user}=await account()
    await Subscription.create({userId:user.id,plan:'PRO',currentPeriodEnd:new Date(Date.now()+86400000)})
    for(let index=0;index<10;index++)await createWebsite(user.id,{...input('https://example.com/pro-'+index),auditIntervalMinutes:60},'pro-'+index)
    await expect(createWebsite(user.id,{...input('https://example.com/eleven'),auditIntervalMinutes:60},'eleven')).rejects.toMatchObject({code:'PLAN_WEBSITE_LIMIT'})
    await expect(updateWebsite(user.id,(await Website.findOne({userId:user.id}))._id,{auditIntervalMinutes:15})).rejects.toMatchObject({code:'PLAN_AUDIT_INTERVAL_LIMIT'})
    await Subscription.updateOne({userId:user.id},{$set:{plan:'BUSINESS'}})
    expect((await createWebsite(user.id,{...input('https://example.com/business'),auditIntervalMinutes:15},'business')).accepted).toBe(true)
  })
  it('revalidates URL edits, preserves reports and blocks edits while an audit is active',async()=>{
    const {user}=await account()
    const {websiteId}=await createWebsite(user.id,input(),'edit-url')
    await updateWebsite(user.id,websiteId,{url:'https://example.org/'})
    expect((await Website.findById(websiteId)).url).toBe('https://example.org/')
    expect(validatePublicWebsite).toHaveBeenCalledWith('https://example.org/')
    await discoverDueAudits(Website)
    await expect(updateWebsite(user.id,websiteId,{url:'https://example.net/'})).rejects.toMatchObject({code:'AUDIT_ALREADY_ACTIVE'})
    await changeWebsiteStatus(user.id,websiteId,'PAUSED')
    const request=vi.fn()
    const worker=createAuditWorker({Website,request})
    await worker.tick();await worker.stop()
    expect(request).not.toHaveBeenCalled()
    expect((await AuditRun.findOne({websiteId})).status).toBe('FAILED')
    await changeWebsiteStatus(user.id,websiteId,'DELETED')
    expect(await AuditRun.countDocuments({websiteId})).toBe(1)
  })
  it('pauses excess websites after downgrade and rejects excess resume',async()=>{
    const {user}=await account()
    await Subscription.create({userId:user.id,plan:'BUSINESS',currentPeriodEnd:new Date(Date.now()+86400000)})
    for(let index=0;index<40;index++)await createWebsite(user.id,{...input('https://example.com/'+index),auditIntervalMinutes:15},'site-'+index)
    const first=await Website.findOne({userId:user.id}).sort({createdAt:1,_id:1}).lean()
    await Subscription.updateOne({userId:user.id},{$set:{plan:'FREE'}})
    await reconcileWebsiteEntitlements(user.id)
    expect(await Website.countDocuments({status:'ACTIVE'})).toBe(1)
    expect((await Website.findById(first._id)).status).toBe('ACTIVE')
    expect(await Website.countDocuments({status:'PAUSED'})).toBe(39)
    expect(await Website.countDocuments({userId:user.id})).toBe(40)
    const paused=await Website.findOne({status:'PAUSED'}).lean()
    await expect(changeWebsiteStatus(user.id,paused._id,'ACTIVE')).rejects.toMatchObject({code:'PLAN_WEBSITE_LIMIT'})
  })
})
