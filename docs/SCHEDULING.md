# Audit scheduling

The scheduler uses one UTC node-cron task every minute and AuditRun persistence. A bounded worker checks queued work every five seconds. Website stores monitoring lifecycle and due dates; AI and optional performance state remain embedded in AuditRun.

## Integration contract

The approved built-in Website model and safe request adapter are loaded by default. AUDIT_INTEGRATION_MODULE is an optional reviewed override, not a required setup value. Website creation is immediately due; creation, schedule edits, pause/resume, archival and dashboard reads use the current entitlement policy.

Website declares the status/nextAuditAt due index. Creation and resume use short owner-serialized transactions; pause/archive is persisted before returning. Dispatch and finalization recheck status, frequency and oldest-active capacity. Missed schedules create one current run, with no large historical backlog.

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

Start with the normal backend start command. Imports and test processes do not launch timers. The built-in integration is available without an environment path; an invalid explicit override logs an error and leaves other API modules available. Disabling the scheduler stops both discovery and dispatch while queued jobs remain durable.

A persistent Node.js process is required; serverless HTTP invocations cannot provide continuous cron execution. Concurrency is per process. Multiple processes share MongoDB claims and unique indexes, but aggregate concurrency grows with process count. Database availability is required for claims, retries and finalization.

A completion callback receives audit ID, structured report, website ID and current AI entitlement. It queues eligible AI work only after report persistence. AI failures remain isolated from successful audits.

Website Details mounts AuditPanel with server-loaded website settings and current entitlements. Initial pending schedules and queued/running runs poll; polling continues while Google analysis is pending/processing, then stops at terminal state. Website lifecycle timestamp changes invalidate history/latest queries, covering subsequent scheduled jobs. Reports, website data and dashboard data refresh after completion.

The older AUDIT_JOB_CONCURRENCY and AUDIT_MAX_RETRIES settings remain accepted for configuration compatibility. Background execution uses JOB_CONCURRENCY and JOB_MAX_ATTEMPTS instead.

Scheduler API reference: [node-cron scheduling options](https://www.nodecron.com/scheduling-options.html).


Google work uses the same worker concurrency budget and current Business ordering, with separate atomic performance claims, bounded attempts, Retry-After and leases. Successful crawl reports commit before Google calls. Crashed Google processing recovers its own phase and never repeats a completed crawl. AI discovery waits for terminal performance state. See AUDITS.md for configuration and data rules.
