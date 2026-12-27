import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp,writeFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import axios from 'axios'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'

// This verification uses isolated records and controlled HTTP failures, never live measurements.
Object.assign(process.env,{NODE_ENV:'test',LOG_LEVEL:'silent',BCRYPT_ROUNDS:'4',BILLING_PROVIDER:'mock',PAGESPEED_ENABLED:'true',
  JWT_ACCESS_SECRET:randomBytes(32).toString('hex'),JWT_REFRESH_SECRET:randomBytes(32).toString('hex')})
const {default:app}=await import('../src/app.js')
const {register}=await import('../src/services/auth/auth.service.js')
const {User}=await import('../src/models/User.js')
const {RefreshSession}=await import('../src/models/RefreshSession.js')
const {Subscription}=await import('../src/models/Subscription.js')
const {Website}=await import('../src/models/Website.js')
const {AuditRun}=await import('../src/models/AuditRun.js')
const {initialPerformance,processPerformance}=await import('../src/services/performance/performance.service.js')
const {createGoogleProvider}=await import('../src/providers/performance/google.provider.js')
const {auditFixture}=await import('../tests/fixtures/ai-audit.js')
const artifacts=await mkdtemp(join(tmpdir(),'flowpilot-performance-qa-'))
const logs={info:(message,data)=>console.info(message,data||''),error:(message)=>console.error(message)}
let mongo,server,environmentPath
try {
  const simulation=process.env.PERFORMANCE_SIMULATION_URL || 'http://127.0.0.1:48261/google'
  const parsed=new URL(simulation)
  if(parsed.protocol!=='http:'||!['127.0.0.1','localhost'].includes(parsed.hostname)||parsed.username||parsed.password)throw new Error('Simulation must be on loopback')
  mongo=await MongoMemoryReplSet.create({binary:{version:'7.0.14'},replSet:{count:1,storageEngine:'wiredTiger'}})
  await mongoose.connect(mongo.getUri('flowpilot_test_performance_'+randomUUID().replaceAll('-','')))
  await Promise.all([User.createIndexes(),RefreshSession.createIndexes(),Subscription.createIndexes(),Website.createIndexes(),AuditRun.createIndexes()])
  const user=await register({name:'Controlled performance verification',email:randomUUID()+'@example.test',password:randomBytes(20).toString('hex')},{})
  const url='https://example.com/'
  const website=await Website.create({userId:user.user.id,name:'Controlled public-site fixture',url,originalUrl:url,status:'ACTIVE',auditIntervalMinutes:1440,nextAuditAt:new Date(),createKey:randomUUID(),createPayloadHash:'a'.repeat(64)})
  const fixture=auditFixture();fixture.report.websiteUrl=url
  const run=await AuditRun.create({...fixture,userId:user.user.id,websiteId:website._id,runKey:randomUUID(),trigger:'MANUAL',performance:initialPerformance(url)})
  const transport=axios.create({adapter:'http',proxy:false})
  const client={get:(endpoint,options)=>{assert.equal(endpoint,'https://www.googleapis.com/pagespeedonline/v5/runPagespeed');return transport.get(simulation+'/pagespeedonline/v5/runPagespeed',options)},
    post:(endpoint,data,options)=>{assert.equal(endpoint,'https://chromeuxreport.googleapis.com/v1/records:queryRecord');return transport.post(simulation+'/v1/records:queryRecord',data,options)}}
  const config={enabled:true,apiKey:'',cruxApiKey:'controlled-test-key',timeoutMs:5000}
  const provider=createGoogleProvider(config,{client,resolver:async()=>[{address:'93.184.216.34',family:4}]})
  await processPerformance(run._id,{provider,config})
  const saved=await AuditRun.findById(run._id).lean()
  assert.equal(saved.status,'COMPLETED');assert.equal(saved.overallScore,80);assert.equal(saved.performance.status,'PENDING')
  assert.equal(saved.performance.mobile.errorCode,'GOOGLE_RATE_LIMITED')
  assert.ok(saved.performance.nextAttemptAt.getTime()-Date.now()>55000)
  assert.ok(saved.performance.mobile.fieldData.every(record=>record.status==='INSUFFICIENT_DATA'&&record.metrics.length===0))
  assert.equal(await AuditRun.countDocuments(),1)
  logs.info('Controlled provider failures preserve one completed report with delayed retry')
  server=app.listen(0,'127.0.0.1');await once(server,'listening')
  const environment={name:'Isolated performance check',values:[
    {key:'baseUrl',value:'http://127.0.0.1:'+server.address().port+'/api/v1'},
    {key:'auditPath',value:'/websites/'+website._id+'/audits/'+run._id},{key:'accessToken',value:user.accessToken}]}
  environmentPath=join(artifacts,'private.environment.yaml')
  await writeFile(environmentPath,JSON.stringify(environment),{mode:0o600})
  const command=process.platform==='win32'?'postman.cmd':'postman'
  // Windows ships postman.exe; avoid a shell so arguments remain literal.
  const child=spawn(process.platform==='win32'?'postman.exe':command,['collection','run',resolve('../postman/collections/performance'),'-e',environmentPath,'--no-report-events','--disable-unicode'],{windowsHide:true,stdio:['ignore','pipe','pipe']})
  let output='';child.stdout.on('data',data=>{output+=data});child.stderr.on('data',data=>{output+=data})
  child.on('error',()=>logs.error('Postman could not start'))
  const [code]=await once(child,'exit')
  await rm(environmentPath,{force:true})
  await writeFile(join(artifacts,'postman-result.txt'),output.replaceAll(user.accessToken,'[redacted]'))
  assert.equal(code,0,'Postman report assertions must pass')
  await writeFile(join(artifacts,'result.json'),JSON.stringify({date:new Date().toISOString(),type:'controlled HTTP simulation',basicAudit:saved.status,performance:saved.performance.status,attempts:saved.performance.attemptCount,retryAfter:saved.performance.nextAttemptAt,reportCount:1,postmanExit:code,liveMeasurements:false},null,2))
  logs.info('Performance API verification passed',{artifacts})
} catch(error) { logs.error('Performance verification failed: '+error.message);process.exitCode=1 }
finally { if(environmentPath)await rm(environmentPath,{force:true});if(server){server.closeAllConnections();await new Promise(done=>server.close(done))}await mongoose.disconnect();await mongo?.stop() }
