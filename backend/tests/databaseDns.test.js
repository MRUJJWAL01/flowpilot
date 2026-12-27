import dns from 'node:dns'
import mongoose from 'mongoose'
import { beforeEach,describe,expect,it,vi } from 'vitest'
const configuration=vi.hoisted(()=>({nodeEnv:'development',mongoUri:'mongodb://127.0.0.1:27017/flowpilot_test_dns',dnsServers:[],database:{serverSelectionTimeoutMS:1000}}))
vi.mock('../src/config/env.js',()=>({env:configuration}))
vi.mock('../src/config/logger.js',()=>({logs:{info:vi.fn(),error:vi.fn()},logFailure:vi.fn()}))
import { connectDatabase } from '../src/config/database.js'
import { logs,logFailure } from '../src/config/logger.js'
describe('database DNS initialization',()=>{
  let resolver,connect
  beforeEach(()=>{
    configuration.nodeEnv='development';configuration.dnsServers=[]
    resolver=vi.spyOn(dns,'setServers').mockImplementation(()=>{})
    connect=vi.spyOn(mongoose,'connect').mockResolvedValue(mongoose)
  })
  it('applies explicitly configured DNS before the MongoDB SRV lookup starts',async()=>{
    configuration.dnsServers=['1.1.1.1','8.8.8.8']
    await connectDatabase()
    expect(resolver).toHaveBeenCalledWith(configuration.dnsServers)
    expect(resolver.mock.invocationCallOrder[0]).toBeLessThan(connect.mock.invocationCallOrder[0])
    expect(logs.info).toHaveBeenCalledWith({serverCount:2},'Configured process DNS servers applied')
  })
  it('leaves the process resolver untouched when no override is configured',async()=>{
    await connectDatabase()
    expect(resolver).not.toHaveBeenCalled();expect(connect).toHaveBeenCalledTimes(1)
  })
  it('shares concurrent connection attempts and initializes DNS once',async()=>{
    configuration.dnsServers=['1.1.1.1']
    await Promise.all([connectDatabase(),connectDatabase()])
    expect(resolver).toHaveBeenCalledTimes(1);expect(connect).toHaveBeenCalledTimes(1)
  })
  it('sanitizes connection failures and allows a later explicit attempt',async()=>{
    const failure=Object.assign(new Error('private driver diagnostic'),{code:'ECONNREFUSED'})
    connect.mockRejectedValueOnce(failure)
    await expect(connectDatabase()).rejects.toThrow('Database initialization failed')
    expect(logFailure).toHaveBeenCalledWith('MongoDB initialization failed',failure)
    await expect(connectDatabase()).resolves.toBe(mongoose.connection)
  })
  it('reuses the global pending promise across module reloads', async()=>{
    let release
    connect.mockReturnValue(new Promise(resolve=>{release=resolve}))
    const pending=connectDatabase()
    vi.resetModules()
    const reloaded=await import('../src/config/database.js')
    const second=reloaded.connectDatabase()
    expect(connect).toHaveBeenCalledTimes(1)
    release(mongoose)
    await Promise.all([pending,second])
  })
  it('reuses a ready connection across module reloads without adding listeners', async()=>{
    await connectDatabase()
    const ready=vi.spyOn(mongoose.connection,'readyState','get').mockReturnValue(1)
    const listenerCount=mongoose.connection.listenerCount('connected')
    vi.resetModules()
    const reloaded=await import('../src/config/database.js')
    await expect(reloaded.connectDatabase()).resolves.toBe(mongoose.connection)
    expect(connect).toHaveBeenCalledTimes(1)
    expect(mongoose.connection.listenerCount('connected')).toBe(listenerCount)
    ready.mockRestore()
  })
  it('disables automatic collection and index creation on production connections', async()=>{
    configuration.nodeEnv='production'
    await connectDatabase()
    expect(connect).toHaveBeenCalledWith(configuration.mongoUri,expect.objectContaining({autoIndex:false,autoCreate:false}))
  })
  it('never changes DNS or connects when running automated tests',async()=>{
    configuration.nodeEnv='test';configuration.dnsServers=['1.1.1.1']
    await expect(connectDatabase()).rejects.toThrow('disabled in automated tests')
    expect(resolver).not.toHaveBeenCalled();expect(connect).not.toHaveBeenCalled()
  })
})
