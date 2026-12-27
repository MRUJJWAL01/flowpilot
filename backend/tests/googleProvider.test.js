import { createServer } from 'node:http'
import { once } from 'node:events'
import axios from 'axios'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGoogleProvider } from '../src/providers/performance/google.provider.js'
import { pageSpeedFixture, cruxFixture } from './fixtures/performance.js'

const target = 'https://example.com/'
const config = { apiKey: 'private-test-google-key', cruxApiKey: 'private-test-crux-key', timeoutMs: 1000 }
describe('Google provider against controlled real HTTP responses', () => {
  let server, provider, mode, requests, client, resolver
  beforeAll(async () => {
    server = createServer(async (request,response) => {
      let raw=''; for await (const chunk of request) raw+=chunk
      const url=new URL(request.url,'http://127.0.0.1')
      requests.push({ method:request.method,path:url.pathname,query:url.searchParams,headers:request.headers,body:raw ? JSON.parse(raw) : null })
      if(mode === 'timeout') return
      if(typeof mode === 'number') { response.writeHead(mode,{'retry-after':'60','content-type':'text/html'});response.end('upstream failure; never expose private-test-google-key');return }
      response.setHeader('content-type','application/json')
      if(mode === 'invalid') { response.end('{bad JSON');return }
      if(mode === 'embedded') { response.end(JSON.stringify({error:{code:429,message:'raw provider text'}}));return }
      response.end(JSON.stringify(url.pathname.includes('queryRecord') ? cruxFixture(JSON.parse(raw).origin ? 'ORIGIN' : 'PAGE',JSON.parse(raw).formFactor) : pageSpeedFixture()))
    })
    server.listen(0,'127.0.0.1');await once(server,'listening')
    const transport=axios.create({adapter:'http',proxy:false})
    const local='http://127.0.0.1:'+server.address().port
    client={
      get:(url,options)=>{ expect(url).toBe('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');return transport.get(local+'/pagespeedonline/v5/runPagespeed',options) },
      post:(url,data,options)=>{ expect(url).toBe('https://chromeuxreport.googleapis.com/v1/records:queryRecord');return transport.post(local+'/v1/records:queryRecord',data,options) },
    }
  })
  afterAll(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))})
  beforeEach(()=>{
    mode='success';requests=[]
    resolver=vi.fn().mockResolvedValue([{address:'93.184.216.34',family:4}])
    provider=createGoogleProvider(config,{client,resolver,schedule:work=>work()})
  })
  it('requests all four categories, the chosen device and key while exposing only normalized findings',async()=>{
    const result=await provider.pageSpeed(target,'mobile')
    expect(requests).toHaveLength(1)
    expect(requests[0].query.getAll('category')).toEqual(['performance','accessibility','best-practices','seo'])
    expect(requests[0].query.get('strategy')).toBe('mobile')
    expect(requests[0].query.get('url')).toBe(target)
    expect(requests[0].query.get('key')).toBe(config.apiKey)
    expect(requests[0].headers.authorization).toBeUndefined()
    expect(requests[0].headers.cookie).toBeUndefined()
    expect(result.scores.performance).toBe(74)
    expect(JSON.stringify(result)).not.toContain(config.apiKey)
  })
  it('allows keyless PageSpeed and keeps desktop distinct',async()=>{
    provider=createGoogleProvider({...config,apiKey:''},{client,resolver,schedule:work=>work()})
    await provider.pageSpeed(target,'desktop')
    expect(requests[0].query.has('key')).toBe(false)
    expect(requests[0].query.get('strategy')).toBe('desktop')
  })
  it('requests scoped CrUX p75 data with a separate key and form factor',async()=>{
    const result=await provider.crux(target,'desktop','ORIGIN')
    expect(requests[0].method).toBe('POST')
    expect(requests[0].body).toEqual({origin:'https://example.com',formFactor:'DESKTOP',metrics:['largest_contentful_paint','interaction_to_next_paint','cumulative_layout_shift']})
    expect(requests[0].query.get('key')).toBe(config.cruxApiKey)
    expect(result).toMatchObject({scope:'ORIGIN',assessment:'PASSED'})
  })
  it.each([[429,'GOOGLE_RATE_LIMITED',true],[503,'GOOGLE_UNAVAILABLE',true],[403,'GOOGLE_ACCESS_DENIED',false],[400,'GOOGLE_REQUEST_REJECTED',false]])('classifies HTTP %s without exposing provider bodies',async(status,code,retryable)=>{
    mode=status
    await expect(provider.pageSpeed(target,'mobile')).rejects.toMatchObject({code,retryable})
    expect(requests).toHaveLength(1)
  })
  it('marks CrUX not-found as insufficient data instead of a successful measurement',async()=>{
    mode=404
    await expect(provider.crux(target,'mobile','PAGE')).rejects.toMatchObject({code:'CRUX_INSUFFICIENT_DATA',retryable:false})
  })
  it('rejects missing CrUX credentials without sending a request',async()=>{
    provider=createGoogleProvider({...config,cruxApiKey:''},{client,resolver,schedule:work=>work()})
    await expect(provider.crux(target,'mobile','PAGE')).rejects.toMatchObject({code:'CRUX_NOT_CONFIGURED'})
    expect(requests).toHaveLength(0)
  })
  it('bounds actual HTTP response time and supports shutdown cancellation',async()=>{
    mode='timeout'
    provider=createGoogleProvider({...config,timeoutMs:30},{client,resolver,schedule:work=>work()})
    await expect(provider.pageSpeed(target,'mobile')).rejects.toMatchObject({code:'GOOGLE_TIMEOUT',retryable:true})
    server.closeAllConnections()
    const signal=AbortSignal.abort()
    await expect(provider.pageSpeed(target,'mobile',signal)).rejects.toMatchObject({code:'GOOGLE_TIMEOUT'})
  })
  it('sanitizes malformed JSON and embedded provider errors',async()=>{
    mode='invalid'
    await expect(provider.pageSpeed(target,'mobile')).rejects.toMatchObject({code:'GOOGLE_INVALID_RESPONSE',retryable:false})
    mode='embedded'
    await expect(provider.pageSpeed(target,'mobile')).rejects.toMatchObject({code:'GOOGLE_RATE_LIMITED',retryable:true,retryAfterMs:30000})
  })
  it('rejects private DNS and permanent missing domains before Google receives a target',async()=>{
    resolver.mockResolvedValue([{address:'127.0.0.1',family:4}])
    await expect(provider.pageSpeed(target,'mobile')).rejects.toMatchObject({code:'PERFORMANCE_UNSAFE_TARGET',retryable:false})
    resolver.mockRejectedValue(Object.assign(new Error('private diagnostic'),{code:'ENOTFOUND'}))
    await expect(provider.pageSpeed(target,'mobile')).rejects.toMatchObject({code:'PERFORMANCE_UNSAFE_TARGET',retryable:false})
    expect(requests).toHaveLength(0)
  })
})
