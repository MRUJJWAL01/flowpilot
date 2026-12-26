import pino from 'pino'
import { env } from './env.js'

export const loggerOptions = {
  name: 'flowpilot-api',
  level: env.nodeEnv === 'test' ? 'silent' : env.logLevel,
  redact: {
    paths: ['executionToken', '*.executionToken', 'passwordHash', 'passwordReset', 'currentTokenHash', 'token', 'tokenHash', 'currentPassword', 'newPassword', 'accessSecret', 'refreshSecret', 'admin',
      '*.passwordHash', '*.passwordReset', '*.currentTokenHash', '*.token', '*.tokenHash', '*.currentPassword', '*.newPassword', '*.accessSecret', '*.refreshSecret',
      'password', 'authorization', 'accessToken', 'refreshToken', 'cookie', 'cookies',
      'apiKey', 'secret', 'secretKey', 'webhookSecret', 'mongoUri', 'jwt', 'payment', 'ai',
      '*.password', '*.authorization', '*.accessToken', '*.refreshToken', '*.cookie', '*.cookies',
      '*.apiKey', '*.secret', '*.secretKey', '*.webhookSecret', '*.mongoUri',
      'req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]',
      'req.body', 'req.query', 'req.headers["x-api-key"]'],
    censor: '[REDACTED]',
  },
}

export const logs = pino({
  ...loggerOptions,
  ...(env.nodeEnv === 'development' ? {
    transport: { target: 'pino-pretty', options: { colorize: true, singleLine: true, translateTime: 'SYS:standard' } },
  } : {}),
})

// Driver messages and stacks can contain credentials, including multiline error messages.
export function logFailure(message, error, logger = logs) {
  logger.error({ errorType: error?.name || 'Error' }, message)
}
