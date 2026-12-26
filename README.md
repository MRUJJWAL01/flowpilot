# FlowPilot

FlowPilot is a SaaS product for website auditing, monitoring and AI-powered recommendations.

The backend includes validated configuration, health/readiness probes, persistent user/session models, password and token services, refresh rotation, session revocation, password recovery, profile management and administrator account management. Registration/login HTTP endpoints are enabled and tested against an isolated MongoDB database.

The React application includes authentication, a responsive account dashboard, account settings and protected Billing. Core billing supports labelled local mock checkout, plan changes, immediate cancellation and server-side entitlements. The audit engine, AuditRun persistence, protected report-read endpoints and reusable report panel are implemented. Website management, the existing safe HTTP integration and Website Details mounting still require the website implementation the user is providing. External-site execution is not yet verified. The scheduler, MongoDB worker, manual queue endpoint and polling controls are implemented behind that integration boundary. OpenRouter AI suggestions and user/admin dashboards are implemented with isolated provider tests. Live website registration, transport integration, genuine AI verification and complete delivery remain blocked as recorded in docs/DELIVERY.md.

## Architecture

One Git repository contains independent frontend and backend npm applications. There is no root package.json or npm workspace. Repository conventions are in [AGENTS.md](AGENTS.md).

```text
flowpilot/
  backend/
    src/
      config/             # environment, auth policy, logging, database/index lifecycle
      constants/          # roles, account statuses, auth errors, plans, HTTP status
      controllers/        # health, auth, account, billing, audit, AI and dashboard handlers
      middleware/         # validation, auth, authorization, CSRF, rate limits, errors
      models/             # User, RefreshSession, Subscription, BillingEvent, AuditRun
      routes/             # versioned routes
      services/
        auth/             # password, token, session, login/register, recovery
        users/
        admin/
        billing/          # checkout, receipts, subscriptions and entitlements
        websites/         # reserved
        audit/            # bounded crawler, HTML analysis, scoring, reports and run lifecycle
        ai/               # grounded suggestions, entitlement, persistence and retries
      providers/
        email/            # explicit development console transport
        payment/          # controlled local mock provider
        ai/               # fixed OpenRouter transport and validated responses
      utils/
      app.js
    scripts/createAdmin.js
    tests/                # unit and isolated real-MongoDB integration tests
    server.js
    .env.example
    package.json
    package-lock.json
  frontend/
    src/
      api/
      components/
      config/
      pages/
      providers/
      routes/
      services/
      utils/
      features/           # auth, billing, audit, AI, dashboards, admin and settings
    .env.example
    package.json
    package-lock.json
  docs/
    openapi.yaml
    AUTHENTICATION.md
    FRONTEND.md
    VERIFICATION.md
    FILES.md
  README.md
  DECISIONS.md
  SECURITY.md
```

Routes define HTTP policy; controllers translate requests/responses; services own business rules; Mongoose models own persistence and indexes. app.js does not bind a port, connect to MongoDB or start jobs. server.js connects, additively creates required authentication, billing and audit indexes and then opens the listener. Startup fails if index creation fails; syncIndexes or automatic index removal is not used.

## Stack and prerequisites

Node.js 24.18.0, npm 12.0.2, JavaScript ES modules, Express 5, MongoDB/Mongoose 9, Zod 4, bcrypt, jsonwebtoken, Pino, Helmet, CORS, cookie-parser and express-rate-limit.

The frontend uses React 19, Vite 8, Tailwind CSS 4, React Router, TanStack Query, Axios, React Hook Form, Zod, Sonner and Lucide. Existing future-feature dependencies are retained. Tests use Vitest, Supertest and mongodb-memory-server; the test server is pinned to MongoDB 7.0.14 for compatibility with this Windows environment.

Use MongoDB Community Server or Atlas for normal development. The test database is separate and temporary.

## Install and configure

```powershell
cd backend
npm.cmd ci
cd ../frontend
npm.cmd ci
cd ..
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
```

npm.cmd avoids this device's PowerShell npm.ps1 execution-policy restriction. Both package-lock.json files remain independent.

Generate two separate JWT signing secrets and put them in backend/.env:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Never commit the resulting values. Secrets are required outside tests, must contain at least 32 UTF-8 bytes and must differ. Automated tests may generate ephemeral test-only keys. There are no production secret defaults.

Key backend settings:

| Setting | Purpose / default |
| --- | --- |
| NODE_ENV / PORT | development / 5000 |
| FRONTEND_URL | http://localhost:5173; trusted browser/reset-link origin |
| MONGODB_URI | mongodb://127.0.0.1:27017/flowpilot |
| JWT_ACCESS_SECRET / JWT_REFRESH_SECRET | Required independent signing secrets |
| JWT_ACCESS_EXPIRES_IN / JWT_REFRESH_EXPIRES_IN | 15m / 7d; positive s/m/h/d duration, access lifetime no longer than session lifetime |
| JWT_ISSUER | flowpilot-api |
| JWT_ACCESS_AUDIENCE / JWT_REFRESH_AUDIENCE | flowpilot-access / flowpilot-refresh |
| BCRYPT_ROUNDS | 12; minimum 10 outside tests |
| PASSWORD_RESET_EXPIRES_MINUTES | 15 |
| AUTH_COOKIE_NAME / AUTH_COOKIE_SAME_SITE | flowpilot_refresh / lax |
| AUTH_COOKIE_SECURE | Empty selects true in production, false otherwise |
| EMAIL_PROVIDER / ALLOW_CONSOLE_RESET_LINKS | console / false |
| ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD | Optional for normal startup; required by admin:create |
| CORS_ORIGINS | Additional exact HTTP(S) browser origins |
| TRUST_PROXY | Empty means false; explicit proxy IPs/CIDRs only |
| AUTH_* rate-limit settings | See .env.example and docs/AUTHENTICATION.md |
| LOG_LEVEL | info |
| TEST_MONGODB_URI | Optional dedicated loopback database with a flowpilot_test_ name |

Production requires HTTPS frontend origins and secure cookies; SameSite=None also requires HTTPS. Console reset-link output is rejected in production. Billing defaults to mock mode with no external account or API key. Stripe and OpenRouter settings remain optional and inactive. Body size, database timeouts, general rate limiting and shutdown deadlines remain configurable in .env.example.

Frontend configuration defaults to VITE_API_BASE_URL=/api/v1 and VITE_API_TIMEOUT_MS=10000. Vite proxies /api to DEV_API_PROXY_TARGET=http://127.0.0.1:5000. Direct API configuration with VITE_API_BASE_URL=http://localhost:5000/api/v1 remains supported. VITE_ variables are public; never place server secrets there.

## MongoDB

For local development, start the MongoDB Windows service and use the default URI. A MongoDB client alone does not start a database server.

For Atlas, create a least-privilege database user, restrict the network allowlist to the backend host and configure its mongodb+srv URI with the flowpilot database. Encode credential characters as required. Never use a production URI for tests.

The backend needs permission to create the declared collections and indexes. User email uniqueness and session TTL/revocation indexes must exist before accepting HTTP traffic. Authentication and Free reads support standalone MongoDB. Billing writes require a MongoDB replica set (a local single-node replica set or Atlas) for atomic subscription/event transactions; standalone writes return an actionable 503.

## Run independently

Terminal 1:

```powershell
cd backend
npm.cmd run dev
```

Terminal 2:

```powershell
cd frontend
npm.cmd run dev
```

Frontend: http://localhost:5173. API: http://localhost:5000/api/v1.

Vite uses strictPort. For local same-origin proxying, set VITE_API_BASE_URL=/api/v1 and restart Vite. Production hosting needs its own /api reverse proxy and index.html fallback; development proxy settings are not production configuration.

## Initial administrator

Set ADMIN_NAME and ADMIN_EMAIL, then read the password without placing it in shell history:

```powershell
$env:ADMIN_NAME = Read-Host 'Administrator name'
$env:ADMIN_EMAIL = Read-Host 'Administrator email'
$adminPasswordInput = Read-Host 'Administrator password' -AsSecureString
$env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $adminPasswordInput).Password
cd backend
npm.cmd run admin:create
Remove-Item Env:\ADMIN_PASSWORD
```

The command validates credentials, hashes the password, creates an ACTIVE ADMIN, rejects duplicate email and closes the database connection. It never promotes an existing USER and never runs automatically during server startup. This command does not issue login tokens; use the login endpoint afterward.

## API and client contract

See [authentication documentation](docs/AUTHENTICATION.md) and [OpenAPI](docs/openapi.yaml).

GET /api/v1/health reports process liveness. GET /api/v1/ready returns 200 with a connected database and 503 otherwise. Probe responses disable caching and remain available when the general API quota is exhausted.

All protected routes use Authorization: Bearer <access-token>. State-changing account requests require X-FlowPilot-CSRF: 1, a trusted browser Origin and application/json where a body is present. Non-browser clients can omit Origin but must still send the application-specific header. Credentialed wildcard CORS is never enabled.

Success responses use { success: true, message, data, meta? }; failures use { success: false, message, code, errors, requestId }. Validation stores transformed values under req.validated without mutating Express query getters.

Registration uses a unique normalized email index. Registration and login have no automatic retries or request-key persistence; explicit login retries create independent sessions. See DECISIONS.md for response-loss limitations.

Frontend forms prevent duplicate submissions while pending and use React Hook Form/Zod validation. Access tokens remain in memory; restoration verifies /auth/me after cookie refresh. Refresh uses one shared promise per tab and Web Locks across supported tabs, with BroadcastChannel for account events. Registration/login/refresh are never blindly retried. See [frontend architecture and routes](docs/FRONTEND.md).

## Verify

```powershell
cd backend
npm.cmd run lint
npm.cmd test
cd ../frontend
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Tests use an isolated temporary MongoDB instance by default. The first run may download its binary. For an existing isolated local test server, set TEST_MONGODB_URI to a loopback replica-set URI with a flowpilot_test_ database. Test helpers delete only known model documents inside the verified test database; they never connect to the normal application URI. If a database cannot start, integration cases are explicitly skipped and must be reported as unverified.

Actual results and remaining checks are in docs/VERIFICATION.md. No deployment, remote changes or push is performed.

## Plans and roadmap

The immutable backend plan configuration remains the source of truth: FREE allows one website and a 1440-minute audit interval without AI; PRO allows ten websites and 60-minute intervals with AI; BUSINESS uses null for unlimited websites, 15-minute intervals, AI and high job priority. Missing subscription records receive Free entitlements. Configurable mock prices are integer paisa, and paid access is synchronized by authenticated server-side completion.

See [billing setup and API contracts](docs/BILLING.md). Configure BILLING_PROVIDER=mock, MOCK_PRO_PRICE_PAISA=100000 and MOCK_BUSINESS_PRICE_PAISA=250000 in backend/.env; the amounts are mock monthly pricing. No credentials or real payments are needed. Open Billing, select a paid plan and confirm mock checkout. Cancellation returns to Free immediately; paid mock access expires after one calendar month without automatic renewal.

See [audit setup, contracts and integration status](docs/AUDITS.md).

Outstanding capabilities include real Stripe billing, website/safe-transport and Website Details integration, persistent scheduling, AI recommendations, business dashboard metrics, administrative user-management screens, production email delivery and deployment/CI.

A sleeping or stopped backend cannot execute continuous background work. Persistent scheduling and recovery can resume missed work but cannot eliminate hosting downtime.

## Background audits

Start the backend normally with npm.cmd start. The scheduler and worker start once after database/index initialization when SCHEDULER_ENABLED=true. JOB_MAX_ATTEMPTS=3, JOB_RETRY_DELAY_MS=30000 and JOB_CONCURRENCY=2 control execution. A persistent Node.js process and MongoDB replica set are required.

Configure the existing Website and safe HTTP integration before enabling real execution. Missing integration is reported in server logs without disabling authentication or billing. Website creation, pause/resume and dashboard wiring remain pending that implementation. See [SCHEDULING.md](docs/SCHEDULING.md) for the contract, schema prerequisites and hosting limits.

## AI, dashboards and delivery

Set AI_PROVIDER=openrouter, AI_API_KEY privately, AI_MODEL=openrouter/free, AI_TIMEOUT_MS=60000 and AI_MAX_RETRIES=3. A missing key leaves authentication and billing available. See [AI setup and troubleshooting](docs/AI.md).

The user dashboard shows owner-scoped audit activity and latest scores. Administrators can open /admin and /admin/users to search, filter, inspect, disable and restore regular accounts. Revoked sessions remain invalid after reactivation. See [dashboard behavior](docs/DASHBOARD.md).

Use Node.js 24. From backend, npm.cmd run demo:seed creates dedicated accounts from DEMO_USER_* and optional DEMO_ADMIN_* variables; existing accounts are preserved. No fake reports or personal accounts are seeded.

[Deployment instructions](docs/DEPLOYMENT.md), [readiness checklist](docs/DELIVERY.md), [verification evidence](docs/VERIFICATION.md) and [demonstration outline](docs/HANDOFF.md) describe actual results and remaining work. Vercel/Render configuration and GitHub Actions are local files only. No live URLs or remote CI success are claimed.
