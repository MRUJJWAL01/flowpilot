import pino from 'pino'
import { env } from './env.js'

export const loggerOptions = {
  name: 'flowpilot-api',
  level: env.nodeEnv === 'test' ? 'silent' : env.logLevel,
  redact: {
    paths: ['executionToken', '*.executionToken', 'passwordHash', 'passwordReset', 'currentTokenHash', 'token', 'tokenHash', 'currentPassword', 'newPassword', 'accessSecret', 'refreshSecret', 'admin',
      '*.passwordHash', '*.passwordReset', '*.currentTokenHash', '*.token', '*.tokenHash', '*.currentPassword', '*.newPassword', '*.accessSecret', '*.refreshSecret',
      'password', 'authorization', 'accessToken', 'refreshToken', 'cookie', 'cookies',
      'pagespeed', 'cruxApiKey', '*.cruxApiKey', 'razorpay', 'keySecret', '*.keySecret', 'apiKey', 'secret', 'secretKey', 'webhookSecret', 'mongoUri', 'jwt', 'payment', 'ai',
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

const connectionErrorHints = Object.freeze({
  ECONNREFUSED: 'Connection refused. For querySrv/queryTxt, check the system DNS resolver.',
  ENOTFOUND: 'Hostname lookup failed. Check the configured hostname and DNS resolver.',
  EAI_AGAIN: 'DNS lookup temporarily unavailable.',
  ETIMEDOUT: 'Connection timed out. Check network access and firewall rules.',
  ECONNRESET: 'Connection reset by the remote server or network.',
  ENODATA: 'DNS lookup returned no matching records.',
  ESERVFAIL: 'DNS resolver could not complete the lookup.',
  EREFUSED: 'DNS resolver refused the lookup.',
})

// Driver messages and stacks can contain credentials, including multiline error messages.
export function logFailure(message, error, logger = logs) {
  const code = Object.hasOwn(connectionErrorHints, error?.code) ? error.code : undefined
  const operation = ['querySrv', 'queryTxt', 'getaddrinfo', 'connect'].includes(error?.syscall) ? error.syscall : undefined
  logger.error({ errorType: error?.name || 'Error',
    ...(code ? { code, hint: connectionErrorHints[code] } : {}),
    ...(operation ? { operation } : {}),
  }, message)
}
