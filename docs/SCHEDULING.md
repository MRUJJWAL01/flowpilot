# Audit scheduling

The scheduler uses one UTC node-cron task every minute and the existing AuditRun collection. A bounded worker checks eligible jobs every five seconds. No additional database entity or field is introduced.

## Integration contract

Website management is absent from this checkout. Set AUDIT_INTEGRATION_MODULE to an existing JavaScript module inside backend exporting Website and the SSRF-safe single-hop request function described in AUDITS.md. Scheduling requires the existing Website schema to contain userId, url, status, nextAuditAt and lastAuditAt. Optional auditIntervalMinutes uses at least the current plan minimum. Missing fields are reported; the scheduler never creates them. The Website Details page and its lifecycle handlers must be supplied before registration, schedule editing, pause/resume and dashboard integration can be verified.

The supplied Website model must declare a compound index on status and nextAuditAt. Configure new websites with nextAuditAt equal to their creation time. Call reconcileWebsiteSchedule after schedule changes or resume. Persist pause/deletion before returning; workers check status again before claiming and completing. Due discovery and worker dispatch enforce current subscription limits, including a deterministic oldest-active-website allowance after downgrade.

## Manual queue contract

POST /api/v1/websites/{websiteId}/audits/run requires live authentication, the existing CSRF header, an Idempotency-Key header (1–128 printable non-space ASCII characters), an empty JSON object and no query parameters. Returns 202 with data.auditId and data.status equal to QUEUED. Matching retries return that original receipt even if execution has progressed. Conflicting reuse returns 409. Ownership is checked before revealing a receipt.

Paused websites and overlapping runs return 409. Current plan frequency violations return 429 with the next eligible UTC time in the error message. Website or transport integration unavailable returns 503. Crawling runs outside the HTTP handler. No new gateway permission infrastructure is added: this repository uses live account authentication and owner-scoped resources.

## Persistence and lifecycle

AuditRun.runKey is owner scoped, with separate manual and scheduled namespaces. Scheduled keys include the website ID and original due timestamp. A unique partial index on websiteId for QUEUED/RUNNING enforces one active run per website. Existing duplicate active runs must be resolved before that index can be created; startup does not silently delete them.

Queue insertion and conditional nextAuditAt advancement share a short MongoDB transaction. An index conflict rolls back advancement. Replica-set MongoDB is required. Network requests never execute inside a transaction.

Retries reuse the same row. QUEUED retry records retain completedAt as the most recent failed-attempt time. Retry eligibility is computed as completedAt plus JOB_RETRY_DELAY_MS times 2^(attemptCount - 1); no retry timestamp column is added. Only classified transient failures retry. Final failures and exhausted leases become FAILED. Attempts and execution leases use atomic compare-and-set updates; only a live execution token may write the final report. A lease lasts 150 seconds, above the crawler's 120-second deadline.

The worker reads current subscriptions when ordering jobs and again before dispatch. Business jobs precede ordinary jobs. Frequency uses prior run history and lastAuditAt, so manual requests cannot bypass limits and failed attempts do not permit unlimited new runs. Retries exclude their own row when checking prior audit frequency.

## Runtime

SCHEDULER_ENABLED=true
JOB_MAX_ATTEMPTS=3
JOB_RETRY_DELAY_MS=30000
JOB_CONCURRENCY=2

Start with the normal backend start command. Imports and test processes do not launch timers. Missing integration leaves the API available and reports background execution as unavailable in server logs. Disabling the scheduler stops automatic discovery and worker dispatch; queued jobs remain durable.

A persistent Node.js process is required; serverless HTTP invocations cannot provide continuous cron execution. Concurrency is per process. Multiple processes share MongoDB claims and unique indexes, but aggregate concurrency grows with process count. Database availability is required for claims, retries and finalization.

A completion callback receives the audit identifier, structured report, website identifier and current AI entitlement. Callback failures are isolated from saved audits; no AI generation is implemented.

Frontend integration: pass websiteId, the server-loaded website and current minAuditIntervalMinutes to AuditPanel. It polls active runs every three seconds, displays actual retry/attempt data, disables ineligible manual requests and refreshes audit/website queries after completion. No Website Details route is created while its implementation is absent.

The older AUDIT_JOB_CONCURRENCY and AUDIT_MAX_RETRIES settings remain accepted for configuration compatibility. Background execution uses JOB_CONCURRENCY and JOB_MAX_ATTEMPTS instead.

Scheduler API reference: [node-cron scheduling options](https://www.nodecron.com/scheduling-options.html).
