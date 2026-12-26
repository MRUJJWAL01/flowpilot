import { createServer } from 'node:http'
import { once } from 'node:events'
import axios from 'axios'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { generateOpenRouterSuggestions } from '../src/providers/ai/openrouter.provider.js'
import { prepareAIReport, validateAISuggestions } from '../src/services/ai/aiReport.service.js'
import { auditFixture, suggestionFixture } from './fixtures/ai-audit.js'

describe('OpenRouter integration against a controlled local HTTP provider', () => {
  let server, client, body, mode
  const config = { apiKey: 'test-key-never-live', model: 'openrouter/free', timeoutMs: 1000 }
  beforeAll(async () => {
    server = createServer(async (req, res) => {
      let raw = ''
      for await (const chunk of req) raw += chunk
      body = JSON.parse(raw)
      if (mode === 'timeout') return
      if (typeof mode === 'number') {
        res.writeHead(mode, { 'content-type': 'text/html', 'retry-after': '60' })
        res.end('Provider error')
        return
      }
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ model: 'test-model:free', choices: [{ finish_reason: 'stop', message: {
        content: mode === 'invalid' ? '{invalid JSON' : JSON.stringify(suggestionFixture()),
      } }] }))
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const transport = axios.create({ adapter: 'http', proxy: false })
    client = { post: (url, data, options) => {
      expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
      return transport.post('http://127.0.0.1:' + server.address().port + '/api/v1/chat/completions', data, options)
    } }
  })
  afterAll(async () => { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)) })
  beforeEach(() => { mode = 'success'; body = null })
  it('uses structured output, grounds recommendations and excludes HTML, credentials and URL queries', async () => {
    const audit = { ...auditFixture(), password: 'account-secret', accessToken: 'jwt-secret' }
    const result = await generateOpenRouterSuggestions(audit, { client, config })
    expect(result.model).toBe('test-model:free')
    expect(result.recommendations[0].evidence).toBe('5 characters')
    const payload = JSON.stringify(body)
    for (const secret of ['private html', 'account-secret', 'jwt-secret', 'token=private', config.apiKey]) expect(payload).not.toContain(secret)
    expect(body.provider.max_price).toEqual({ prompt: 0, completion: 0 })
    expect(body.response_format.type).toBe('json_schema')
    expect(body.tools).toBeUndefined()
  })
  it('rejects malformed model JSON without retry classification', async () => {
    mode = 'invalid'
    await expect(generateOpenRouterSuggestions(auditFixture(), { client, config })).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE', retryable: false })
  })
  it.each([[401, 'AI_AUTHENTICATION_FAILED', false], [403, 'AI_AUTHENTICATION_FAILED', false],
    [429, 'AI_RATE_LIMITED', true], [503, 'AI_PROVIDER_UNAVAILABLE', true], [400, 'AI_REQUEST_REJECTED', false]])(
    'classifies HTTP %s safely, including non-JSON error bodies', async (status, code, retryable) => {
      mode = status
      await expect(generateOpenRouterSuggestions(auditFixture(), { client, config })).rejects.toMatchObject({ code, retryable })
    })
  it('aborts timed-out requests and makes missing configuration explicit', async () => {
    mode = 'timeout'
    await expect(generateOpenRouterSuggestions(auditFixture(), { client, config: { ...config, timeoutMs: 30 } })).rejects.toMatchObject({ code: 'AI_TIMEOUT', retryable: true })
    server.closeAllConnections()
    await expect(generateOpenRouterSuggestions(auditFixture(), { client, config: { ...config, apiKey: '' } })).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' })
    await expect(generateOpenRouterSuggestions(auditFixture(), { client, config: { ...config, model: 'paid/model' } })).rejects.toMatchObject({ code: 'AI_MODEL_UNAVAILABLE' })
  })
  it('rejects invented findings, percentage claims and HTML while restoring saved evidence', () => {
    const input = prepareAIReport(auditFixture())
    const output = suggestionFixture()
    output.recommendations[0].evidence = 'invented evidence'
    expect(validateAISuggestions(output, input).recommendations[0].evidence).toBe('5 characters')
    output.recommendations[0].findingCode = 'UNSEEN'
    expect(() => validateAISuggestions(output, input)).toThrow()
    output.recommendations[0].findingCode = 'TITLE_LENGTH:0'
    output.summary = 'Guaranteed 99% improvement'
    expect(() => validateAISuggestions(output, input)).toThrow()
  })
})
