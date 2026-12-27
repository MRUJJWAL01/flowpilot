import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import http from 'node:http'
import { gzipSync } from 'node:zlib'
import { once } from 'node:events'
import { normalizeWebsiteUrl, resolvePublicTarget, createSafeHttpClient, validatePublicWebsite } from '../src/services/websites/safeHttp.service.js'
describe('safe public HTTP', () => {
  let server, origin
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/robots.txt') { res.writeHead(404); return res.end() }
      if (req.url === '/denied') { res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end('{}') }
      if (req.url === '/slow') return
      res.setHeader('Content-Type', 'text/html')
      if (req.url === '/zip') { res.setHeader('Content-Encoding', 'gzip'); return res.end(gzipSync('x'.repeat(5000))) }
      if (req.url === '/large') return res.end('x'.repeat(5000))
      if (req.url === '/private') { res.writeHead(302, { Location: 'http://169.254.169.254/' }); return res.end() }
      res.end('<html><title>Fixture</title></html>')
    })
    server.listen(0, '127.0.0.1'); await once(server, 'listening')
    origin = 'http://127.0.0.1:' + server.address().port
  })
  afterAll(async () => { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)) })
  it.each(['http://127.0.0.1','http://2130706433','http://0x7f000001','http://[::1]','http://[::ffff:127.0.0.1]',
    'http://10.1.1.1','http://172.16.1.1','http://192.168.1.1','http://169.254.169.254','http://[fc00::1]',
    'http://[fe80::1]','http://192.0.2.1','http://localhost','ftp://example.com','https://u:p@example.com','http://example.com:8080'])('blocks %s', (url) => { expect(() => normalizeWebsiteUrl(url)).toThrow() })
  it('normalizes ordinary URLs', () => {
    expect(normalizeWebsiteUrl(' HTTPS://EXAMPLE.COM:443/a#top ')).toBe('https://example.com/a')
    expect(normalizeWebsiteUrl('example.com')).toBe('https://example.com/')
  })
  it('rejects mixed DNS and permanent nonexistent domains', async () => {
    await expect(resolvePublicTarget('https://public.example', async () => [{ address:'93.184.215.14',family:4 },{ address:'10.0.0.1',family:4 }])).rejects.toMatchObject({code:'SSRF_BLOCKED'})
    await expect(resolvePublicTarget('https://public.example', async () => { throw Object.assign(new Error(),{code:'ENOTFOUND'}) })).rejects.toMatchObject({code:'DNS_FAILURE',retryable:false})
  })
  function transport() {
    const resolver=vi.fn().mockResolvedValue([{address:'93.184.215.14',family:4}])
    const send=vi.fn((url,options,done)=>{
      options.lookup(url.hostname,{},(_error,address,family)=>{expect(address).toBe('93.184.215.14');expect(family).toBe(4)})
      expect(options.agent).toBe(false)
      expect(options.headers).not.toHaveProperty('Authorization')
      expect(options.headers).not.toHaveProperty('Cookie')
      return http.request(new URL(url.pathname,origin),{...options,lookup:undefined},done)
    })
    return {client:createSafeHttpClient({resolver,httpRequest:send}),resolver,send}
  }
  it('pins the validated DNS address and strips client secrets',async()=>{
    const {client,resolver}=transport()
    const response=await client('http://public.example/',{headers:{Authorization:'test-secret',Cookie:'test-cookie'}})
    expect(response.statusCode).toBe(200);expect(response.downloadedBytes).toBeGreaterThan(0)
    expect(resolver).toHaveBeenCalledTimes(1)
  })
  it('blocks a private redirect before another request',async()=>{
    const {client,send}=transport()
    await expect(validatePublicWebsite('http://public.example/private',{request:client})).rejects.toMatchObject({code:'SSRF_BLOCKED'})
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('respects explicit robots denial before fetching a page',async()=>{
    const request=vi.fn().mockResolvedValue({statusCode:200,headers:{'content-type':'text/plain'},body:Buffer.from('User-agent: *\nDisallow: /')})
    await expect(validatePublicWebsite('https://example.com/',{request})).rejects.toMatchObject({code:'ROBOTS_RESTRICTED',retryable:false})
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0]).toBe('https://example.com/robots.txt')
  })
  it('reports explicit crawler denial even when the error body is not HTML',async()=>{
    const {client}=transport()
    await expect(validatePublicWebsite('http://public.example/denied',{request:client})).rejects.toMatchObject({code:'CRAWLER_BLOCKED',retryable:false})
  })
  it('bounds compressed/decompressed sizes and timeouts',async()=>{
    const {client}=transport()
    for(const path of ['/large','/zip']) await expect(client('http://public.example'+path,{maxBytes:1000})).rejects.toMatchObject({code:'RESPONSE_TOO_LARGE'})
    await expect(client('http://public.example/slow',{timeoutMs:30})).rejects.toMatchObject({code:'REQUEST_TIMEOUT'})
  })
})
