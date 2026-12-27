# Performance persistence plan

Status: approved by the user on 2026-12-27. Existing User, RefreshSession, Subscription, BillingEvent, Website and AuditRun fields remain unchanged. No new model or collection.

## Proposed AuditRun addition

One optional typed performance subdocument, absent on historical audits. Strict Mongoose subdocuments; no Mixed, JSON blob, raw Google response, screenshots, HTML or API key storage.

| Path | Type and purpose |
| --- | --- |
| performance.status | DISABLED, PENDING, PROCESSING, COMPLETED, PARTIAL or FAILED |
| performance.requestedUrl | Bounded public homepage URL associated with this saved audit |
| performance.queuedAt / startedAt / completedAt | UTC Dates |
| performance.attemptCount | Nonnegative integer, maximum three execution attempts |
| performance.nextAttemptAt | Retry eligibility Date |
| performance.retryable | Boolean |
| performance.errorCode / errorMessage | Bounded sanitized text |
| performance.executionToken / leaseExpiresAt | Private bounded token and Date for atomic claims and stale-worker fencing; omitted from public output |
| performance.mobile / desktop | Optional typed device results, described below |

## Device results

- status: PENDING, AVAILABLE, UNAVAILABLE or FAILED.
- fetchedAt, measuredAt: Dates; finalUrl: bounded public URL; lighthouseVersion: bounded text.
- sourceAuditId: optional AuditRun ObjectId and reused Boolean for recent same-owner/site/URL cache reuse. Original measurement timestamps are preserved.
- scores: optional numeric performance, accessibility, bestPractices and seo values in 0-100. Missing values stay absent.
- labMetrics: bounded typed list of name (LCP, CLS, FCP, SPEED_INDEX, TBT, TTFB), numeric value and unit (ms or unitless). Lab results are not real-user measurements.
- opportunities: at most 30 typed records with id, title, description, category, optional score/displayValue/savingsMs/savingsBytes. No arbitrary details tables or resource bodies.
- fieldData: at most two typed PAGE/ORIGIN records, with source (PAGESPEED_CRUX or CRUX_API), status (AVAILABLE, PARTIAL, INSUFFICIENT_DATA or UNAVAILABLE), URL, fetchedAt, optional collectionStart/collectionEnd Dates, assessment (PASSED, FAILED or INSUFFICIENT_DATA), and up to three typed metrics (LCP, INP, CLS; numeric p75/value, ms or unitless, GOOD/NEEDS_IMPROVEMENT/POOR).
- errorCode/errorMessage: bounded sanitized text; retryable Boolean for partial provider failures.

## Proposed additive indexes

1. performance.status, performance.nextAttemptAt, performance.leaseExpiresAt for durable performance queue discovery/recovery.
2. userId, websiteId, performance.requestedUrl, performance.completedAt descending for recent owner-scoped cache lookup.

Existing runKey, active-audit, history, audit lease and AI indexes remain intact. The additive db:indexes command creates required indexes before production traffic; startup creation follows DB_ENSURE_INDEXES and defaults off in production. No destructive migration, record rewrite or backfill of old audits.

## Lifecycle and response contract

New successful crawls persist a pending/disabled performance state in the same report transaction. A separate phase in the existing shared worker performs homepage mobile/desktop requests; provider failure never changes the completed basic audit. Successful device results survive retries. The phase has an independent lease sized for provider deadlines, three bounded attempts and backoff. Disabled/paused/deleted or foreign sites are never dispatched.

Existing owner-protected audit detail/latest reads receive only an additive optional performance object with explicit availability, source, units, scope, timestamps and retry state. Existing scores and history contracts stay unchanged; Lighthouse scores do not replace the FlowPilot health score. No new public API route.

AI processing waits for the new performance phase to reach a terminal state and then receives its available structured findings; legacy audits remain compatible. No completed historical AI result is regenerated. The frontend polls pending performance and stops at a terminal state.

Configuration additions, with no credential overwrite: PAGESPEED_ENABLED=true, optional PAGESPEED_API_KEY, PAGESPEED_TIMEOUT_MS=60000, optional CRUX_API_KEY for the official fallback. Missing provider credentials/data do not block basic audits.
