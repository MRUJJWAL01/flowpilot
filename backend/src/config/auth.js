import { env } from './env.js'

export const authConfig = Object.freeze({
  ...env.auth,
  issuer: env.jwt.issuer,
  accessAudience: env.jwt.accessAudience,
  refreshAudience: env.jwt.refreshAudience,
  accessSecret: env.jwt.accessSecret,
  refreshSecret: env.jwt.refreshSecret,
  accessSeconds: env.jwt.accessSeconds,
  refreshSeconds: env.jwt.refreshSeconds,
  algorithm: 'HS256',
  csrfHeader: 'X-FlowPilot-CSRF',
  csrfValue: '1',
})
