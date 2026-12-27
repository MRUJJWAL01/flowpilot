# Core feature verification

Current Google integration and verification: [PERFORMANCE_VERIFICATION.md](PERFORMANCE_VERIFICATION.md). Earlier evidence below is retained in its original context.

Historical core-integration review. The current final review, parser/job fixes and rerun evidence are in [FINAL_VERIFICATION.md](FINAL_VERIFICATION.md).

Date: 2026-12-27 (Asia/Calcutta). Local changes only; no staging, commit, push, database reset or deployment.

## Repository baseline

The review inspected models, routes/controllers/middleware, audit/AI workers and providers, billing/entitlements, frontend routes/forms/cache handling, tests, environment validation and deployment documentation. Existing Razorpay work and other user changes were preserved. Baseline: 257 backend tests across 26 files and 117 frontend tests across 14 files passed; both lint commands and the frontend build passed.

| Feature | Before | After | Evidence |
| --- | --- | --- | --- |
| Website model and lifecycle | MISSING | COMPLETE locally | Approved Website model; protected CRUD/status/archive routes and real MongoDB tests |
| Public URL validation and safe transport | MISSING | IMPLEMENTED | All-answer public-address checks, connection pinning, redirect validation, TLS, body bounds and robots checks |
| Audit engine/checks | PARTIALLY IMPLEMENTED | COMPLETE locally | Existing crawler/scoring retained; content, button names, empty-alt review, structured-data presence and sample coverage added |
| Report persistence/scoring | COMPLETE component; integration missing | INTEGRATED | Actual Website/AuditRun transaction tests; preserved old scores, versioned html-v2 |
| Scheduler/worker/retries | COMPLETE component; integration missing | INTEGRATED | Built-in adapter; real persistent initial execution, current-plan checks and existing lease/backoff tests |
| AI provider/validation/retries | COMPLETE component; live verification missing | INTEGRATED | Existing strict/grounded provider preserved; current live outcome below |
| Website listing/Details | MISSING | IMPLEMENTED | Forms, lifecycle confirmations, history, reports, real score trends and Free upgrade guidance |
| Dashboard synchronization | PARTIALLY IMPLEMENTED | FIXED | Real Website counts/active usage and initial/recurring report refresh |
| Subscription lifecycle | PARTIALLY IMPLEMENTED | INTEGRATED | Atomic create/resume limits; deterministic downgrade pause and paid access checks |
| Authentication/admin/mock/Razorpay | COMPLETE with documented provider gates | PRESERVED | Baseline and final regression results; no role/session/payment architecture replacement |

The first real browser pass exposed reports remaining invisible when the page loaded before an AuditRun existed. Polling now covers an initial due schedule and invalidates history/latest when website timestamps change. Mobile checks then exposed hidden table labels escaping scroll containers; positioned scroll containers fix the overflow. Form input and idempotency keys survive request failures; mutation controls prevent repeated submission.

## Data and API changes

User approved the Website fields/indexes in WEBSITE_SCHEMA_PLAN.md before model creation. No existing entity field or duplicate audit model was added. Website creation keys/payload digests are private typed columns; a constant accepted receipt is replayed even after edits/archive. User.updatedAt is conditionally advanced to serialize per-owner transactional capacity writes; authVersion is untouched. Archived records and historical reports are retained. A partial key index permits preexisting documents without create keys; conflicting duplicate active URLs still require explicit repair before unique index creation, never automatic deletion.

New API routes: GET/POST /api/v1/websites; GET/PATCH/DELETE /api/v1/websites/:websiteId; PATCH /api/v1/websites/:websiteId/status. Existing audit/AI/billing/auth/admin routes are retained. The contract is in WEBSITES.md and openapi.yaml. No microservice gateway/permission catalog exists here; live authentication and object-level owner checks protect the new routes.

New frontend routes: /websites and /websites/:websiteId. Existing standalone audit report/history navigation is preserved. Website removal archives monitoring and retains owner-readable reports.

No dependency was added or removed by this work. The existing ipaddr.js, Cheerio, robots-parser, Zod, node-cron and Node HTTP/zlib APIs were reused. Existing Razorpay dependency/package edits belong to the preceding implementation and were preserved.

## Verification results

| Check | Actual result |
| --- | --- |
| Full backend suite | PASS: 288 tests across 28 files; zero failures/skips; isolated MongoDB 7.0.14 replica set |
| Backend lint | PASS, including the final safe-HTTP refinement |
| Final safe HTTP/crawler regression | PASS: 37 tests across safeHttp and audit; explicit non-HTML denial responses remain classified as crawler restrictions |
| Final provider diagnostic logging regression | PASS: 9 controlled-provider tests |
| Full frontend suite | PASS: 121 tests across 15 files; zero failures/skips |
| Final list/manual-control regression | PASS: 9 tests across website forms/list, scheduling controls and reports |
| Frontend lint and production build | PASS after the compact listing action; entry 339.12 kB / 106.32 kB gzip |
| OpenAPI parse/references | PASS: 37 paths and 388 local references resolved |
| Real Chrome/public-site flow | PASS: 20 checks using actual HTTP, backend, scheduler, worker and disposable MongoDB |
| Viewport checks | PASS: no horizontal overflow at 320, 375, 768, 1024 and 1440 pixels on Free and paid Website Details |
| Live AI generation | BLOCKED: both real audit requests ended FAILED / AI_REQUEST_REJECTED; no fabricated recommendations |
| Independent provider configuration diagnostic | Actual HTTP 429; zero-price routing retained; no claim of successful inference |
| Secret/working-tree review | PASS: 303 reviewed text files; three deliberate URI sanitization fixtures only; real env files ignored/untracked; git diff --check passed |
| Deployment/remote CI | NOT RUN; no live URLs or hosted-origin result claimed |

Live reports: https://example.com/ and https://example.org/, each COMPLETED with one inspected page, score 72/100 and scoringVersion html-v2. These public homepages had no eligible same-origin internal links in the bounded sample. The first report was verified on Free with AI upgrade guidance; a real mock checkout then activated Pro and the second site registered under the new allowance. Owner-readable reports and dashboard links were verified. Audit histories remained completed when AI failed. No existing personal account/database was modified.

Artifacts: C:/Users/Dell/AppData/Local/Temp/flowpilot-frontend-qa-zuJMpy/result.json and screenshots in that directory. Earlier failed runs exposed initial polling and mobile hidden-label overflow and were corrected before this passing run. The later compact listing Run Audit action reuses the same tested eligibility control; its affected unit suites and final lint/build passed after that small addition.

Authentication, refresh/session revocation, password recovery, admin access/status changes, mock billing, Razorpay signatures/state/idempotency, scheduler lease recovery and AI validation/backoff all remain in the passing full backend regression. Website-specific tests include actual transactional owner capacity under concurrent creation, Pro ten-site capacity, Business fifteen-minute intervals, a forty-to-one downgrade that pauses 39 without deleting records, active-job URL-edit protection, paused-job dispatch and persistent report completion.

Current manual actions: resolve OpenRouter free model/account/rate-limit availability and retry eligible analysis through its existing endpoint/UI; configure real Razorpay test plans/webhook settings when required; configure production email and perform explicitly authorized deployment/browser-origin checks. Existing provider keys were preserved. No privacy routing restriction was removed and no paid model was substituted.

## Manual configuration and limits

No new required environment variable. AUDIT_INTEGRATION_MODULE may remain empty to select the built-in integration; it is only an override. AI_API_KEY/AI_MODEL and the legacy OPENROUTER_API_KEY/OPENROUTER_MODEL aliases remain supported. AI keys and all existing MongoDB/JWT/Razorpay secrets were preserved, not printed or overwritten.

Razorpay requires valid test keys, distinct Pro/Business plan IDs and matching webhook secret/dashboard setup. Production email remains console-only. Real hosting deployment, production-origin cookie behavior and remote CI remain unverified.

A persistent Node process and replica-set MongoDB are required. Sleeping/free/serverless HTTP deployments do not guarantee continuous cron execution. Multiple instances share claim safety but increase aggregate request concurrency and maintain per-process rate limits. At scale, owner scans, bounded priority discovery, report history and network concurrency require measurement and indexed cursor/worker improvements.

Safe requests accept default HTTP/HTTPS ports only, reject mixed public/private DNS responses, preserve TLS verification and bypass ambient HTTP proxies by using native sockets. Registration validation is bounded to eight seconds, public bodies to 2 MiB, and all audit hops to 32 within 120 seconds. Pages are limited to homepage plus five unique internal pages; internal query variants, sensitive actions and assets are excluded. Sitemap checking is a bounded root-shape check, not XSD validation. No browser JavaScript, Lighthouse/Core Web Vitals, full accessibility certification or domain ownership verification is claimed.

Official references reviewed: [Node HTTP](https://nodejs.org/docs/latest-v24.x/api/http.html), [ipaddr.js](https://github.com/whitequark/ipaddr.js), [OpenRouter structured output](https://openrouter.ai/docs/guides/features/structured-outputs), [free routing](https://openrouter.ai/openrouter/free). The provider remains explicitly free-model-only with zero-price routing caps and local response validation.

## Reproduce

Run npm.cmd test and npm.cmd run lint independently in backend and frontend; run npm.cmd run build in frontend. From repository root, node backend/scripts/verifyFrontend.js --websites-only creates disposable accounts/replica-set storage and exercises two public sites through the actual browser, backend, scheduler and safe transport. It uses real OpenRouter only when the privately configured key is available. Actual provider failures are recorded rather than replaced with fabricated recommendations. See its temporary result.json/screenshots.

Suggested commit message: feat: complete website management and secure audit integration. No commit was created.


## Files created or modified in this task

- backend/.env.example
- backend/scripts/verifyFrontend.js
- backend/scripts/qa/websiteChecks.js
- backend/src/models/Website.js
- backend/src/validators/website.validator.js
- backend/src/controllers/website.controller.js
- backend/src/routes/website.routes.js
- backend/src/routes/index.js
- backend/src/config/auditIndexes.js
- backend/src/services/websites/website.service.js
- backend/src/services/websites/safeHttp.service.js
- backend/src/services/websites/auditIntegration.js
- backend/src/services/audit/integration.service.js
- backend/src/services/audit/crawler.service.js
- backend/src/services/audit/url.service.js
- backend/src/services/audit/html.service.js
- backend/src/services/audit/report.service.js
- backend/src/constants/audit.js
- backend/src/services/dashboard/summary.service.js
- backend/src/providers/ai/openrouter.provider.js
- backend/tests/helpers/database.js
- backend/tests/websites.test.js
- backend/tests/safeHttp.test.js
- backend/tests/audit.test.js
- backend/tests/auditRun.test.js
- backend/tests/dashboard.test.js
- frontend/src/features/websites/websites.api.js
- frontend/src/features/websites/components/WebsiteForm.jsx
- frontend/src/features/websites/components/WebsiteActions.jsx
- frontend/src/features/websites/pages/WebsitesPage.jsx
- frontend/src/features/websites/pages/WebsiteDetailsPage.jsx
- frontend/src/features/audit/components/AuditPanel.jsx
- frontend/src/features/audit/components/AuditRunControls.jsx
- frontend/src/features/dashboard/pages/DashboardPage.jsx
- frontend/src/components/layout/navigation.js
- frontend/src/routes/AppRoutes.jsx
- frontend/src/constants/routes.js
- frontend/src/api/apiErrors.js
- frontend/src/utils/formatters.js
- frontend/src/tests/websites.test.jsx
- README.md
- DECISIONS.md
- SECURITY.md
- docs/WEBSITES.md
- docs/WEBSITE_SCHEMA_PLAN.md
- docs/CORE_VERIFICATION.md
- docs/openapi.yaml
- docs/AUDITS.md
- docs/SCHEDULING.md
- docs/DASHBOARD.md
- docs/FRONTEND.md
- docs/AI.md
- docs/DELIVERY.md
- docs/DEPLOYMENT.md
- docs/VERIFICATION.md
- docs/FILES.md
- docs/HANDOFF.md

The ignored backend/.env received only the corrected integration comment; no values changed. Other baseline uncommitted Razorpay/package/document changes remain preserved and are not attributed to this task.
