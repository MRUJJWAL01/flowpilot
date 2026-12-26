# Audit persistence proposal

Status: AuditRun model and fields approved by the user on 2026-12-26. The existing website implementation will be provided by the user; no Website model is authorized for creation here.

The current checkout contains authentication and core mock billing. Website management, a Website model, a Website Details page and an SSRF-safe HTTP utility are absent.

## AuditRun

New model: backend/src/models/AuditRun.js.

Requested fields:
- userId and websiteId: required ObjectId ownership references.
- runKey: required string, globally unique after user scoping.
- trigger: MANUAL / SCHEDULED.
- status: QUEUED / RUNNING / COMPLETED / FAILED.
- startedAt, completedAt: optional dates.
- durationMs and attemptCount: nonnegative integers.
- overallScore: optional bounded 0–100 number; absent for unsuccessful runs.
- categoryScores: explicit typed seo, performance, accessibility and bestPractices score fields.
- crawledPages: bounded typed subdocuments containing URL, response status, success/failure, timing, byte sizes, redirect count, compression, extracted HTML metrics and passed/failed/unmeasured checks.
- issues: bounded typed subdocuments with code, category, severity, title, description, affectedPage, evidence and recommendation.
- report: typed metadata containing websiteUrl, auditDate, page totals, scoring version and a string-array of limitations. The API assembles the full JSON response from these typed fields; no JSON/Mixed blob is stored.
- errorMessage: optional sanitized text.
- createdAt, updatedAt: dates.

Additional lifecycle fields needed for safe execution:
- failureCode: optional classified failure identifier.
- retryable: boolean.
- executionToken: optional private string for compare-and-set completion.
- leaseExpiresAt: optional date so a crashed execution can be safely reclaimed later.

Indexes: unique runKey; (userId, websiteId, createdAt descending, _id descending); (status, leaseExpiresAt).

A run is claimed atomically, and only the current execution token can finalize its report. Retries reuse the same run document. Crawling occurs outside HTTP handlers and outside database transactions. Final report persistence and website lastAuditAt synchronization use a short database transaction, reusing the already approved replica-set requirement.

## Website integration

Reuse the user-provided Website model, SSRF-protected HTTP utility and Website Details page. Their code is required before persistence, ownership and UI integration can be completed. No replacement website module will be created.

No User, RefreshSession, Subscription or BillingEvent fields change. No arbitrary JSON/Mixed fields, raw HTML, credentials or API secrets are stored.
