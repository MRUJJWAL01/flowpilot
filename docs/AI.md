# AI suggestions

OpenRouter receives only a sanitized structured report: verified findings, bounded HTTP/HTML measurements and scores, plus available normalized Lighthouse and CrUX observations. No raw HTML, account information or credentials are sent in report data. A backend API key authenticates the request.

## Configuration

AI_PROVIDER=openrouter
AI_API_KEY=
AI_MODEL=openrouter/free
AI_TIMEOUT_MS=60000
AI_MAX_RETRIES=3

OPENROUTER_API_KEY and OPENROUTER_MODEL remain accepted as legacy aliases. AI_API_KEY and AI_MODEL take precedence. Missing credentials do not prevent application startup. Free models are required; routing caps prompt/completion prices at zero and requires structured-output support. Model availability and provider privacy settings can cause a request to fail.

## HTTP contract

GET /api/v1/websites/{websiteId}/audits/{auditId}/suggestions returns data.analysis with status, summary, recommendations, provider, model, generatedAt, attemptCount, errorCode, errorMessage, nextAttemptAt and canRetry. AI fields remain separate from ordinary audit report reads.

POST /api/v1/websites/{websiteId}/audits/{auditId}/suggestions/retry requires the CSRF header, an empty JSON object, no query parameters and a client-generated Idempotency-Key. Returns 202 with data.auditId and data.status equal to PENDING. Matching keys replay that original receipt; cross-audit key reuse for the same owner returns 409. Only incomplete, failed or expired analysis can be retried, within the remaining attempt budget. Pending/live processing/completed analysis returns 409; a future retry time returns 429.

Both endpoints require live authentication, website/audit ownership, a completed audit and current Pro/Business entitlement. Free access returns 403 AI_PLAN_REQUIRED. Missing provider configuration returns 503 AI_NOT_CONFIGURED. Previous results are preserved after downgrade but cannot be read through AI endpoints.

## Execution and storage

AI results use the approved typed AuditRun.ai subdocument. Private lease tokens and retry keys are excluded from API responses. Atomic claims and token/lease checks prevent concurrent writers from replacing a valid result. Retries reuse the same analysis; four total attempts are allowed with the default retry configuration, and manual requests never reset the count.

The existing background worker shares its concurrency budget between audits, Google analysis and AI analysis. AI waits while the performance phase is pending/processing, then includes available device scores, lab metrics and scoped field data. Failed Google work does not block AI permanently or repeat the crawl. Discovery excludes disabled accounts and selects current Business jobs before applying its bounded candidate limit. Completed eligible reports missing AI state are recovered by bounded discovery. No AI request runs inside an HTTP handler or database transaction. A provider failure cannot change the underlying COMPLETED audit status.

Transient network failures, timeouts, 429 and upstream 5xx responses use exponential backoff starting at 30 seconds, honoring Retry-After up to 24 hours. Invalid credentials, missing configuration and invalid model responses are terminal for that attempt sequence unless an eligible manual retry remains.

OpenRouter does not provide application-level exactly-once inference guarantees here. A timeout or crash after provider acceptance can cause another provider request after recovery; database claims prevent simultaneous valid leases and duplicate saved results. Provider-side cancellation cannot be guaranteed.

## Validation and privacy

A strict response schema limits recommendations to 20. Every recommendation references a saved finding and affected page. Problem/evidence/priority come from that finding. Unknown references, HTML, percentage claims and guaranteed benefits are rejected. This is structural grounding, not proof of factual correctness of all generated advice.

Website strings remain untrusted data. System instructions separate them from analysis instructions; no tools or commands are enabled. Browser rendering uses plain React text. URLs lose credentials, query strings, fragments and obvious sensitive path segments before leaving the backend. Obvious email/token strings are redacted. Data minimization cannot identify every possible personal detail in website text; review provider privacy requirements before production use.

## Verification boundary

Provider tests use controlled responses. Live AI verification requires an eligible, genuinely saved completed audit and a working key. Website registration and Details are integrated. Current live-site and AI outcomes are recorded in PERFORMANCE_VERIFICATION.md, with earlier evidence in FINAL_VERIFICATION.md; a configured key does not establish a successful provider request.

Sources: [OpenRouter free router](https://openrouter.ai/openrouter/free), [structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs), [provider routing](https://openrouter.ai/docs/guides/routing/provider-selection).
