import { z } from 'zod'
import { apiClient, ApiClientError } from '../api/apiClient.js'
import { logs } from '../utils/logs.js'

const healthResponse = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.object({ service: z.literal('flowpilot-api'), version: z.literal('v1'), status: z.literal('healthy') }),
})

export async function getHealth({ signal } = {}) {
  const response = await apiClient.get('/health', { signal })
  const result = healthResponse.safeParse(response.data)
  if (!result.success) {
    logs.error('Unexpected health response', { status: response.status, code: 'INVALID_RESPONSE' })
    throw new ApiClientError('The API returned an unexpected health response.', { status: response.status, code: 'INVALID_RESPONSE' })
  }
  return result.data
}
