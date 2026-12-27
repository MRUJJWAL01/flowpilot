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
  it.each(['64:ff9b::401d:1101', '64:ff9b::d8c6:4f01', '64:ff9b::93.184.215.14'])('accepts public IPv4 embedded in the well-known NAT64 prefix: %s', async (address) => {
    const target = await resolvePublicTarget('https://public.example/', async () => [{ address, family: 6 }])
    expect(target.address).toBe(address)
    expect(target.family).toBe(6)
    expect(() => normalizeWebsiteUrl('https://[' + address + ']/')).not.toThrow()
  })
  it.each(['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.0.1', '169.254.169.254',
    '100.64.0.1', '192.0.2.1', '198.18.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255'])('blocks non-public IPv4 embedded in NAT64: %s', async (ipv4) => {
    const address = '64:ff9b::' + ipv4
    expect(() => normalizeWebsiteUrl('http://[' + address + ']/')).toThrow()
    await expect(resolvePublicTarget('https://public.example/', async () => [{ address, family: 6 }])).rejects.toMatchObject({ code: 'SSRF_BLOCKED' })
  })
  it('keeps local-use NAT64 and other transition ranges blocked', () => {
    for (const address of ['64:ff9b:1::d8c6:4f01', '2002:d8c6:4f01::', '::ffff:0:216.198.79.1']) {
      expect(() => normalizeWebsiteUrl('https://[' + address + ']/')).toThrow()
    }
  })
  it('rejects mixed public and private NAT64 answers before opening a socket', async () => {
    const send = vi.fn()
    const client = createSafeHttpClient({ resolver: async () => [
      { address: '64:ff9b::d8c6:4f01', family: 6 }, { address: '64:ff9b::a00:1', family: 6 },
    ], httpsRequest: send })
    await expect(client('https://public.example/')).rejects.toMatchObject({ code: 'SSRF_BLOCKED' })
    expect(send).not.toHaveBeenCalled()
  })
  it('pins the original validated NAT64 address and family to the transport', async () => {
    const address = '64:ff9b::d8c6:4f01'
    const send = vi.fn((url, options, done) => {
      options.lookup(url.hostname, {}, (error, pinned, family) => {
        expect(error).toBeNull(); expect(pinned).toBe(address); expect(family).toBe(6)
      })
      options.lookup(url.hostname, { all: true }, (error, records) => {
        expect(error).toBeNull(); expect(records).toEqual([{ address, family: 6 }])
      })
      return http.request(new URL(url.pathname, origin), { ...options, family: 4, lookup: undefined }, done)
    })
    const client = createSafeHttpClient({ resolver: async () => [{ address, family: 6 }], httpsRequest: send })
    expect((await client('https://public.example/')).statusCode).toBe(200)
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('blocks a NAT64 metadata redirect before making another request', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ statusCode: 404, headers: {}, body: Buffer.alloc(0) })
      .mockResolvedValueOnce({ statusCode: 302, headers: { location: 'https://[64:ff9b::169.254.169.254]/' }, body: Buffer.alloc(0) })
    await expect(validatePublicWebsite('https://public.example/', { request })).rejects.toMatchObject({ code: 'SSRF_BLOCKED' })
    expect(request).toHaveBeenCalledTimes(2)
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
  it('accepts a public SPA whose missing robots.txt returns its HTML fallback', async () => {
    const body = Buffer.from('<!doctype html><html><head><title>Public website</title></head><body><div id="root"></div></body></html>')
    const request = vi.fn(async url => ({ url, statusCode: 200, headers: { 'content-type': 'text/html' }, body }))
    const result = await validatePublicWebsite('https://public.example/', { request })
    expect(result.finalUrl).toBe('https://public.example/')
    expect(request).toHaveBeenCalledTimes(2)
  })
  it('still enforces valid robots rules surrounded by malformed or HTML lines', async () => {
    const request = vi.fn().mockResolvedValue({ statusCode: 200, headers: { 'content-type': 'text/html' },
      body: Buffer.from('<html>\nnot a rule\nUser-agent: *\nDisallow: /\n</html>') })
    await expect(validatePublicWebsite('https://public.example/', { request })).rejects.toMatchObject({ code: 'ROBOTS_RESTRICTED' })
    expect(request).toHaveBeenCalledTimes(1)
  })
  it.each([401, 403, 429])('keeps explicit robots HTTP denial blocked: %s', async statusCode => {
    const request = vi.fn().mockResolvedValue({ statusCode, headers: {}, body: Buffer.from('<html>Challenge</html>') })
    await expect(validatePublicWebsite('https://public.example/', { request })).rejects.toMatchObject({ code: 'CRAWLER_BLOCKED' })
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('does not ignore temporary robots server failures', async () => {
    const request = vi.fn().mockResolvedValue({ statusCode: 503, headers: {}, body: Buffer.alloc(0) })
    await expect(validatePublicWebsite('https://public.example/', { request })).rejects.toMatchObject({ code: 'ROBOTS_UNAVAILABLE', retryable: true })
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
