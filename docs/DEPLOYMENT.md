# Deployment

Review the verification and production gates in DELIVERY.md before treating a deployment as production ready. Local startup changes must be included in the code deployed to hosting.

## Prerequisites

Use Node.js 24 and independent frontend/backend installs. Billing transactions, durable audit queueing and final audit synchronization require a MongoDB replica set. MongoDB Atlas or a configured local replica set can provide it. If Atlas SRV resolution fails on the local network, use the DNS troubleshooting below. A direct connection to the configured database succeeded on 2026-12-28 with the explicit local DNS override. Disposable test databases pass independently.

The backend requires distinct JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values of at least 32 bytes, MONGODB_URI and the actual HTTPS FRONTEND_URL. Keep secrets in hosting environment settings. Use backend/.env and frontend/.env locally, and their .env.production counterparts for production. Both sets are ignored by Git. Import production values into the corresponding hosting project; never put backend credentials in frontend settings.

## Environment selection

Backend npm run dev uses .env. Backend npm start preloads .env.production when present; NODE_ENV=production also selects that file for backend configuration. Production never falls back to the local .env file. Platform environment variables take precedence. For production administrative commands, use node --env-file=.env.production scripts/createAdmin.js, with explicit administrator credentials.

Vite npm run dev uses .env and npm run build uses .env.production overrides. Set backend production FRONTEND_URL to the actual HTTPS frontend origin and frontend production VITE_API_BASE_URL to the HTTPS backend URL plus /api/v1. Supply the actual deployment domains in hosting environment settings. Production cookies use Secure and SameSite=None for separate sites. Existing database/provider credentials are retained; the files do not create a separate database or switch mock billing to Razorpay.

## Local startup troubleshooting

JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct and at least 32 UTF-8 bytes. Missing or short values intentionally stop startup. Generate each independently; never copy secret values into examples.

A querySrv ECONNREFUSED error with an Atlas mongodb+srv URI indicates the configured DNS resolver refused the SRV lookup. On 2026-12-27, system DNS failed while both 1.1.1.1 and 8.8.8.8 resolved the records, and a read-only database ping succeeded using those resolvers in an isolated diagnostic process. This did not change Windows DNS settings or application environment values.

Fix the system/network DNS configuration, or explicitly set DNS_SERVERS=1.1.1.1,8.8.8.8 in backend/.env for this local network. The setting accepts IPv4/IPv6 addresses and is applied before MongoDB connects. Then run npm run dev normally. Empty DNS_SERVERS keeps the system resolver. This affects Node DNS resolution in the backend process only and never changes Windows DNS.

For a one-off diagnostic without changing environment configuration, this command affects only that Node process:

```powershell
node --input-type=module -e "import dns from 'node:dns'; dns.setServers(['1.1.1.1','8.8.8.8']); await import('./server.js')"
```

Use approved network DNS on managed infrastructure. The application does not silently replace system DNS. Operational logs include allowlisted network codes and lookup operations without logging database URLs, driver messages or credentials.

## Backend on Render

1. Create a Web Service from the reviewed repository with backend as Root Directory, Node 24, installation npm ci --omit=dev, start npm start and health path /api/v1/ready. The root render.yaml encodes these settings and disables automatic deployment.
2. Choose the Free compute plan explicitly. No paid service or purchase is required by this configuration.
3. Supply MONGODB_URI and FRONTEND_URL; use generated distinct JWT secrets. Set AUTH_COOKIE_SECURE=true. For unrelated frontend/backend sites, AUTH_COOKIE_SAME_SITE=none is required by the current cookie design. Keep CORS_ORIGINS empty unless additional reviewed HTTPS frontend origins are needed.
4. Default BILLING_PROVIDER=mock needs no credentials. To use Razorpay Test Mode, configure the test keys, plan IDs and signing secret in RAZORPAY.md and register the actual HTTPS /api/v1/billing/webhooks/razorpay URL. Live keys are rejected. Prices remain integer paisa; no actual payment was performed during this implementation.
5. Add AI_API_KEY privately for OpenRouter and AI_MODEL=openrouter/free. Keep AI_TIMEOUT_MS=60000 and AI_MAX_RETRIES=3 unless there is a reason to change them.
6. Leave AUDIT_INTEGRATION_MODULE empty to use the built-in Website model and safe HTTP adapter. Configure it only for a reviewed override. Scheduler defaults: SCHEDULER_ENABLED=true, JOB_MAX_ATTEMPTS=3, JOB_RETRY_DELAY_MS=30000, JOB_CONCURRENCY=2.
7. Optionally configure PAGESPEED_ENABLED=true, PAGESPEED_API_KEY and PAGESPEED_TIMEOUT_MS=60000; add CRUX_API_KEY only for direct field-data fallback. Keys are backend-only. Missing keys or provider data do not block startup/basic reports. Google work shares the persistent worker and per-process quota controls; free service quotas are not guaranteed.
8. After an authorized manual deploy, check /api/v1/health and /api/v1/ready, then inspect sanitized startup logs. The readiness endpoint confirms database connectivity, not website integration, AI provider availability or continuous background execution.

Render Free web services sleep after 15 minutes without inbound traffic. Scheduled audits and AI work stop while the process sleeps; queued MongoDB state survives and can resume after wake-up. Free background workers are not offered. No continuous 24/7 scheduling guarantee is made, and no keep-awake workaround is installed. Use a persistent process on an appropriate hosting plan or your own infrastructure when continuous scheduling becomes a business requirement.

## Express backend on Vercel

Set TRUST_PROXY=1 in the Vercel backend Production and Preview environments, save and redeploy the changed code. The parser accepts empty/false/0 for direct connections, 1/true for exactly one proxy hop, or comma-separated IPv4/IPv6 addresses and CIDRs. Boolean true is a one-hop alias, never unrestricted trust. Unsupported hop counts and malformed values fail startup. The sanitized backend/.env.example documents defaults.

Express applies this setting before rate-limit middleware handles requests. Client IPs come from Express using the trusted X-Forwarded-For chain. Vercel overwrites external X-Forwarded-For values; RFC Forwarded is not used as an alternative identity source. See [Vercel request headers](https://vercel.com/docs/headers/request-headers#x-forwarded-for) and [Express proxy trust](https://expressjs.com/en/guide/behind-proxies.html). API and authentication limiters keep their default IP validation, IPv6 subnet handling and enforcement. No validation checks are disabled. Startup logs include the effective nonsecret trustProxy value for troubleshooting.

Proxy validation on 2026-12-28: backend lint and the final full suite passed (370 tests, 37 files); frontend lint, 134 tests and the production build passed. One initial concurrent-suite startup timeout passed on isolated retry and on the clean backend-only full rerun. The smoke collection passed all 22 assertions across seven requests on the canonical live domain, including public health, both root 404s, website authentication and frontend CORS/preflight. Live endpoint checks do not confirm the new proxy setting until the changed code and TRUST_PROXY=1 are redeployed; inspect the effective startup log afterward.

The previous IP/CIDR-only parser rejected 1 and true rather than silently converting them to false. An effective false value therefore means an empty/missing setting or a different deployed revision/scope; inspect the effective startup log and re-enter exactly 1 without quotes in Vercel. Environment settings apply to a new deployment, not an already running revision.

Keep FRONTEND_URL=https://flowpilot-beige-kappa.vercel.app and VITE_API_BASE_URL=https://flowpilot-backend-weld.vercel.app/api/v1 in their respective hosting projects. Empty CORS_ORIGINS already permits FRONTEND_URL; use that optional CSV only for additional explicitly approved origins. Do not use generated deployment URLs as the frontend API base because deployment protection may require Vercel Authentication. No secret changes are needed.

After redeployment, GET / and GET /api/v1 remain HTTP 404 with code ROUTE_NOT_FOUND; GET /api/v1/health returns HTTP 200 with success=true and data.status=healthy; unauthenticated GET /api/v1/websites returns HTTP 401 with code AUTH_REQUIRED. The health route is public, needs no MongoDB or credentials and exposes no proxy/configuration values. GET /api/v1/ready verifies database readiness separately. Check runtime logs for HTTP proxy trust configured with numeric trustProxy=1 and confirm forwarded-header validation errors no longer occur for Vercel requests.

Use backend as Root Directory, Express as Framework Preset, Node 24 and npm ci. Leave Build Command and Output Directory overrides disabled; do not enter the literal command default. Import private backend production settings into the Vercel Production environment, including NODE_ENV=production, MONGODB_URI, distinct JWT secrets, the HTTPS FRONTEND_URL and secure cookie settings. Ignored .env.production files are not uploaded through Git.

Vercel can discover src/app.js directly, so database initialization cannot depend exclusively on server.js. The exported app now awaits the shared database/index initializer before database-dependent API requests. Simultaneous cold requests share one promise; warm requests reuse the connection and verified indexes. Failed initialization returns sanitized HTTP 503 with DATABASE_UNAVAILABLE, and a later request can recover. GET /api/v1/health stays available without MongoDB. GET /api/v1/ready confirms database readiness after initialization. POST /api/v1/auth/login is the login method; browser GET requests to that path remain 404.

The HTTP export does not start node-cron, audit workers, Google performance analysis or AI queue processing. Those jobs require a separately running persistent process using the same database; the existing npm start entry point runs them when SCHEDULER_ENABLED=true. Deploying only the Express Function does not provide continuous background execution.

Before the fix was deployed, live checks on 2026-12-28 returned health 200, readiness 503 and POST login 500 after about ten seconds. Local regression tests cover direct Express exports against an isolated MongoDB replica set. Recheck the saved smoke and authentication collections after deploying changed code. Redeploying an unchanged Git revision cannot apply a local fix.

Verification on 2026-12-28: backend lint and 91 tests across ten focused files passed, including a production-mode direct-export child process with real isolated MongoDB and both roles. Against the configured shared Atlas database through a temporary loopback direct-export listener, all 32 Postman assertions passed: readiness 200 after a 5.8-second cold start, user/admin POST login 200 in 640/662 ms, profile retrieval, logout and revoked-token rejection. Verification sessions were logged out and the temporary listener was stopped. The production frontend build passed with VITE_API_TIMEOUT_MS=30000; set that value in the frontend hosting environment and rebuild. These local results do not verify that the changed code is deployed.

Official Express entry point guidance: [Express on Vercel](https://vercel.com/docs/frameworks/backend/express).

## Frontend on Vercel

Import the repository with Root Directory frontend. Use Node 24, npm ci, npm run build and dist output. frontend/vercel.json supplies Vite settings and a SPA fallback for protected deep links.

Set VITE_API_BASE_URL to the actual HTTPS backend URL followed by /api/v1. VITE_API_TIMEOUT_MS defaults to 10000. DEV_API_PROXY_TARGET is for local Vite development only. Backend credentials must never use VITE_ names.

Unrelated vercel.app and onrender.com sites may encounter browser restrictions on third-party cookies even with Secure/SameSite=None. Prefer same-site custom domains when available. Alternatively, configure a reviewed same-origin API rewrite before the SPA fallback, with source /api/:path* and destination equal to the actual backend origin plus /api/:path*. Then use VITE_API_BASE_URL=/api/v1. No placeholder proxy target is installed.

Verify registration, login, refresh, logout, protected deep-link reload, admin role guards and CSRF behavior in a real browser on the actual deployed origins. This has not been performed because no deployment is available. Do not weaken cookie, CORS or CSRF policy to hide configuration problems.

## CI and demo accounts

.github/workflows/ci.yml runs backend/frontend npm ci, lint and tests, then the frontend build. Backend tests create a disposable MongoDB replica set. CI fails if it cannot create that database; credentials or paid providers are not required. The workflow uses the current Node 24 action releases (checkout/setup-node v7 and cache v6). Remote GitHub Actions has not been run by this agent.

For a private demonstration, configure DEMO_USER_NAME, DEMO_USER_EMAIL and DEMO_USER_PASSWORD, optionally the three DEMO_ADMIN_* counterparts, then run npm.cmd run demo:seed from backend. The script creates accounts only when absent and preserves existing passwords, roles and status. It does not create fake audit reports or paid subscriptions. Use the labelled mock billing UI to exercise plans. Share any credentials privately.

The production email provider is still console-only and does not deliver reset emails. Configure a real delivery integration before enabling production password recovery; do not enable console reset links in production.

Sources checked on 2026-12-27: [Render Free](https://render.com/docs/free), [Render Node versions](https://render.com/docs/node-version), [Render Blueprint fields](https://render.com/docs/blueprint-spec), [Vercel Vite/SPAs](https://vercel.com/docs/frameworks/frontend/vite), [checkout](https://github.com/actions/checkout), [setup-node](https://github.com/actions/setup-node), [cache](https://github.com/actions/cache).
