import { isIP } from 'node:net'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import pino from 'pino'
import { z } from 'zod'

const environmentFile = process.env.NODE_ENV === 'production' ? '.env.production' : '.env'
dotenv.config({ path: fileURLToPath(new URL('../../' + environmentFile, import.meta.url)), quiet: true })
const logs = pino({ name: 'flowpilot-config' })
const integer = (fallback, min, max) => z.coerce.number().int().min(min).max(max).default(fallback)
const boolean = (fallback) => z.enum(['true', 'false']).default(String(fallback)).transform((value) => value === 'true')
const durationSeconds = (value) => {
  const match = /^([1-9]\d*)(s|m|h|d)$/.exec(value)
  return match ? Number(match[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[match[2]] : NaN
}
const duration = (fallback) => z.string().default(fallback).refine((value) =>
  Number.isSafeInteger(durationSeconds(value)) && durationSeconds(value) <= 31536000,
'Use a positive duration with s, m, h or d units (maximum one year)')
const origin = z.string().url().refine((value) => {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
    url.pathname === '/' && !url.search && !url.hash
}, 'Must be an HTTP(S) origin without credentials, a path, query or fragment')
const proxyAddress = z.string().refine((value) => {
  const [address, prefix, extra] = value.split('/')
  const version = isIP(address)
  return version !== 0 && extra === undefined && (prefix === undefined ||
    (/^\d+$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128)))
}, 'Must be an explicit proxy IP address or CIDR')
const csv = (schema) => z.string().default('').transform((value) =>
  value.split(',').map((item) => item.trim()).filter(Boolean)).pipe(z.array(schema))

const trustProxy = z.string().trim().default('').transform((value) => {
  const mode = value.toLowerCase()
  if (!mode) return undefined
  if (['false', '0'].includes(mode)) return false
  if (['1', 'true'].includes(mode)) return 1
  return value.split(',').map((item) => item.trim()).filter(Boolean)
}).pipe(z.union([z.undefined(), z.literal(false), z.literal(1), z.array(proxyAddress).min(1)]))

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  VERCEL: z.enum(['0', '1']).optional(),
  PORT: integer(5000, 1, 65535),
  FRONTEND_URL: origin.default('http://localhost:5173'),
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^\s/]+(?:\/[^\s]*)?$/, 'Must be a MongoDB connection URI')
    .default('mongodb://127.0.0.1:27017/flowpilot'),
  DNS_SERVERS: csv(z.string().refine(value => isIP(value) !== 0, 'Must be an IPv4 or IPv6 DNS server address')),
  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  JWT_ACCESS_EXPIRES_IN: duration('15m'),
  JWT_REFRESH_EXPIRES_IN: duration('7d'),
  JWT_ISSUER: z.string().min(1).max(200).default('flowpilot-api'),
  JWT_ACCESS_AUDIENCE: z.string().min(1).max(200).default('flowpilot-access'),
  JWT_REFRESH_AUDIENCE: z.string().min(1).max(200).default('flowpilot-refresh'),
  BCRYPT_ROUNDS: integer(12, 4, 16),
  PASSWORD_RESET_EXPIRES_MINUTES: integer(15, 1, 60),
  AUTH_COOKIE_NAME: z.string().regex(/^[A-Za-z0-9_]+$/).default('flowpilot_refresh'),
  AUTH_COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  AUTH_COOKIE_SECURE: z.preprocess((value) => value === '' ? undefined : value, z.enum(['true', 'false']).optional()),
  ALLOW_CONSOLE_RESET_LINKS: boolean(false),
  AUTH_RATE_LIMIT_WINDOW_MS: integer(900000, 1000, 3600000),
  AUTH_REGISTER_MAX: integer(10, 1, 100000),
  AUTH_LOGIN_MAX: integer(10, 1, 100000),
  AUTH_FORGOT_MAX: integer(5, 1, 100000),
  AUTH_RESET_MAX: integer(10, 1, 100000),
  AUTH_REFRESH_MAX: integer(30, 1, 100000),
  AUTH_CHANGE_MAX: integer(5, 1, 100000),
  AUTH_ACCOUNT_COOLDOWN_MS: integer(60000, 1000, 3600000),
  ADMIN_NAME: z.string().optional(),
  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  TEST_MONGODB_URI: z.string().optional(),
  BILLING_PROVIDER: z.enum(['mock', 'razorpay']).default('mock'),
  MOCK_PRO_PRICE_PAISA: integer(100000, 1, Number.MAX_SAFE_INTEGER),
  MOCK_BUSINESS_PRICE_PAISA: integer(250000, 1, Number.MAX_SAFE_INTEGER),
  PAYMENT_PROVIDER: z.enum(['stripe', 'mock', 'razorpay']).optional(),
  RAZORPAY_KEY_ID: z.string().trim().optional(), RAZORPAY_KEY_SECRET: z.string().trim().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().trim().optional(),
  RAZORPAY_PRO_PLAN_ID: z.string().trim().optional(), RAZORPAY_BUSINESS_PLAN_ID: z.string().trim().optional(),
  RAZORPAY_SUBSCRIPTION_TOTAL_COUNT: integer(12, 1, 100), RAZORPAY_CURRENCY: z.literal('INR').default('INR'),
  PAGESPEED_ENABLED: boolean(true),
  PAGESPEED_API_KEY: z.string().trim().optional(),
  PAGESPEED_TIMEOUT_MS: integer(60000, 1000, 120000),
  CRUX_API_KEY: z.string().trim().optional(),
  AI_PROVIDER: z.enum(['openrouter']).default('openrouter'),
  OPENROUTER_API_KEY: z.string().optional(),
  AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().trim().min(1).max(200).optional(),
  AI_TIMEOUT_MS: integer(60000, 1000, 120000),
  AI_MAX_RETRIES: integer(3, 0, 10),
  OPENROUTER_MODEL: z.string().default('openrouter/free'),
  EMAIL_PROVIDER: z.enum(['console']).default('console'),
  AUDIT_INTEGRATION_MODULE: z.preprocess((value) => value === '' ? undefined : value, z.string().trim().min(1).optional()),
  AUDIT_JOB_CONCURRENCY: integer(3, 1, 100),
  AUDIT_MAX_INTERNAL_PAGES: integer(5, 1, 1000),
  AUDIT_REQUEST_TIMEOUT_MS: integer(10000, 1, 300000),
  AUDIT_MAX_RETRIES: integer(3, 0, 20),
  SCHEDULER_ENABLED: boolean(true),
  JOB_MAX_ATTEMPTS: integer(3, 1, 20),
  JOB_RETRY_DELAY_MS: integer(30000, 1000, 3600000),
  JOB_CONCURRENCY: integer(2, 1, 100),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGINS: csv(origin),
  TRUST_PROXY: trustProxy,
  API_RATE_LIMIT_WINDOW_MS: integer(900000, 1000, 3600000),
  API_RATE_LIMIT_MAX: integer(300, 1, 100000),
  BODY_LIMIT_BYTES: integer(102400, 1024, 1048576),
  DB_SERVER_SELECTION_TIMEOUT_MS: integer(5000, 100, 60000),
  DB_CONNECT_TIMEOUT_MS: integer(10000, 100, 60000),
  DB_ENSURE_INDEXES: z.preprocess((value) => value === '' ? undefined : value, z.enum(['true', 'false']).optional()),
  SHUTDOWN_TIMEOUT_MS: integer(10000, 1000, 60000),
}).superRefine((value, ctx) => {
  if (value.BILLING_PROVIDER === 'razorpay') {
    for (const field of ['RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) {
      if (!value[field]) ctx.addIssue({ code: 'custom', path: [field], message: 'Required for Razorpay billing' })
    }
    if (!/^rzp_test_[A-Za-z0-9]+$/.test(value.RAZORPAY_KEY_ID || '')) ctx.addIssue({ code: 'custom', path: ['RAZORPAY_KEY_ID'], message: 'Use a Razorpay test key' })
    for (const field of ['RAZORPAY_PRO_PLAN_ID', 'RAZORPAY_BUSINESS_PLAN_ID']) {
      if (!/^plan_[A-Za-z0-9]+$/.test(value[field] || '')) ctx.addIssue({ code: 'custom', path: [field], message: 'Configure a test plan' })
    }
    if (value.RAZORPAY_PRO_PLAN_ID === value.RAZORPAY_BUSINESS_PLAN_ID) ctx.addIssue({ code: 'custom', path: ['RAZORPAY_BUSINESS_PLAN_ID'], message: 'Plans must differ' })
  }
  const problem = (field) => ctx.addIssue({ code: 'custom', path: [field], message: 'Invalid authentication configuration' })
  for (const field of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if ((value.NODE_ENV !== 'test' || value[field]) && Buffer.byteLength(value[field] || '', 'utf8') < 32) problem(field)
  }
  if (value.JWT_ACCESS_SECRET && value.JWT_ACCESS_SECRET === value.JWT_REFRESH_SECRET) problem('JWT_REFRESH_SECRET')
  if (value.JWT_ACCESS_AUDIENCE === value.JWT_REFRESH_AUDIENCE) problem('JWT_REFRESH_AUDIENCE')
  if (durationSeconds(value.JWT_ACCESS_EXPIRES_IN) > durationSeconds(value.JWT_REFRESH_EXPIRES_IN)) problem('JWT_ACCESS_EXPIRES_IN')
  if (value.NODE_ENV !== 'test' && value.BCRYPT_ROUNDS < 10) problem('BCRYPT_ROUNDS')
  const secure = value.AUTH_COOKIE_SECURE === 'true' || (value.AUTH_COOKIE_SECURE === undefined && value.NODE_ENV === 'production')
  if (value.AUTH_COOKIE_SAME_SITE === 'none' && (!secure || !value.FRONTEND_URL.startsWith('https://'))) problem('AUTH_COOKIE_SAME_SITE')
  if (value.NODE_ENV === 'production') {
    if (!secure) problem('AUTH_COOKIE_SECURE')
    if (!value.FRONTEND_URL.startsWith('https://') || value.CORS_ORIGINS.some((item) => !item.startsWith('https://'))) problem('FRONTEND_URL')
    if (value.ALLOW_CONSOLE_RESET_LINKS) problem('ALLOW_CONSOLE_RESET_LINKS')
  }
})

export function parseEnv(source) {
  const result = envSchema.safeParse(source)
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]
    logs.error({ fields }, 'Invalid application configuration')
    throw new Error('Invalid environment configuration. Check: ' + fields.join(', '))
  }
  const value = result.data
  return Object.freeze({
    nodeEnv: value.NODE_ENV,
    port: value.PORT,
    frontendUrl: new URL(value.FRONTEND_URL).origin,
    frontendOrigins: [...new Set([new URL(value.FRONTEND_URL).origin, ...value.CORS_ORIGINS.map((item) => new URL(item).origin)])],
    mongoUri: value.MONGODB_URI,
    dnsServers: value.DNS_SERVERS,
    jwt: { accessSecret: value.JWT_ACCESS_SECRET || randomBytes(32).toString('hex'),
      refreshSecret: value.JWT_REFRESH_SECRET || randomBytes(32).toString('hex'),
      accessExpiresIn: value.JWT_ACCESS_EXPIRES_IN, refreshExpiresIn: value.JWT_REFRESH_EXPIRES_IN,
      accessSeconds: durationSeconds(value.JWT_ACCESS_EXPIRES_IN), refreshSeconds: durationSeconds(value.JWT_REFRESH_EXPIRES_IN),
      issuer: value.JWT_ISSUER, accessAudience: value.JWT_ACCESS_AUDIENCE, refreshAudience: value.JWT_REFRESH_AUDIENCE },
    auth: { bcryptRounds: value.BCRYPT_ROUNDS, resetMinutes: value.PASSWORD_RESET_EXPIRES_MINUTES,
      cookieName: value.AUTH_COOKIE_NAME, cookieSameSite: value.AUTH_COOKIE_SAME_SITE,
      cookieSecure: value.AUTH_COOKIE_SECURE === undefined ? value.NODE_ENV === 'production' : value.AUTH_COOKIE_SECURE === 'true',
      allowConsoleResetLinks: value.ALLOW_CONSOLE_RESET_LINKS,
      rateLimit: { windowMs: value.AUTH_RATE_LIMIT_WINDOW_MS, registerMax: value.AUTH_REGISTER_MAX,
        loginMax: value.AUTH_LOGIN_MAX, forgotMax: value.AUTH_FORGOT_MAX, resetMax: value.AUTH_RESET_MAX,
        refreshMax: value.AUTH_REFRESH_MAX, changeMax: value.AUTH_CHANGE_MAX, accountCooldownMs: value.AUTH_ACCOUNT_COOLDOWN_MS } },
    admin: { name: value.ADMIN_NAME, email: value.ADMIN_EMAIL, password: value.ADMIN_PASSWORD },
    testMongoUri: value.TEST_MONGODB_URI,
    billing: { provider: value.BILLING_PROVIDER, proAmountPaisa: value.MOCK_PRO_PRICE_PAISA, businessAmountPaisa: value.MOCK_BUSINESS_PRICE_PAISA },
    razorpay: { keyId: value.RAZORPAY_KEY_ID, keySecret: value.RAZORPAY_KEY_SECRET, webhookSecret: value.RAZORPAY_WEBHOOK_SECRET,
      plans: { PRO: value.RAZORPAY_PRO_PLAN_ID, BUSINESS: value.RAZORPAY_BUSINESS_PLAN_ID },
      totalCount: value.RAZORPAY_SUBSCRIPTION_TOTAL_COUNT, currency: value.RAZORPAY_CURRENCY },
    pagespeed: { enabled: value.PAGESPEED_ENABLED, apiKey: value.PAGESPEED_API_KEY, timeoutMs: value.PAGESPEED_TIMEOUT_MS, cruxApiKey: value.CRUX_API_KEY },
    ai: { provider: value.AI_PROVIDER, apiKey: value.AI_API_KEY?.trim() || value.OPENROUTER_API_KEY?.trim(),
      model: value.AI_MODEL || value.OPENROUTER_MODEL, timeoutMs: value.AI_TIMEOUT_MS, maxRetries: value.AI_MAX_RETRIES },
    emailProvider: value.EMAIL_PROVIDER,
    audit: { concurrency: value.AUDIT_JOB_CONCURRENCY, maxInternalPages: value.AUDIT_MAX_INTERNAL_PAGES,
      requestTimeoutMs: value.AUDIT_REQUEST_TIMEOUT_MS, maxRetries: value.AUDIT_MAX_RETRIES, integrationModule: value.AUDIT_INTEGRATION_MODULE },
    jobs: { enabled: value.SCHEDULER_ENABLED, maxAttempts: value.JOB_MAX_ATTEMPTS,
      retryDelayMs: value.JOB_RETRY_DELAY_MS, concurrency: value.JOB_CONCURRENCY },
    logLevel: value.LOG_LEVEL,
    trustProxy: value.VERCEL === '1' ? 1 : value.TRUST_PROXY ?? (value.NODE_ENV === 'production' ? 1 : false),
    proxySource: value.VERCEL === '1' ? 'vercel' : value.TRUST_PROXY === undefined ? 'environment-default' : 'TRUST_PROXY',
    rateLimit: { windowMs: value.API_RATE_LIMIT_WINDOW_MS, max: value.API_RATE_LIMIT_MAX },
    bodyLimitBytes: value.BODY_LIMIT_BYTES,
    database: { serverSelectionTimeoutMS: value.DB_SERVER_SELECTION_TIMEOUT_MS, connectTimeoutMS: value.DB_CONNECT_TIMEOUT_MS,
      ensureIndexes: value.DB_ENSURE_INDEXES === undefined ? value.NODE_ENV !== 'production' : value.DB_ENSURE_INDEXES === 'true' },
    shutdownTimeoutMs: value.SHUTDOWN_TIMEOUT_MS,
  })
}

export const env = parseEnv(process.env)
if (env.nodeEnv !== 'test') logs.info('Application configuration validated')
