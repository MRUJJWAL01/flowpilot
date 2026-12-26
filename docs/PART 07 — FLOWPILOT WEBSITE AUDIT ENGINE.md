PART 07 — FLOWPILOT BACKGROUND JOBS AND SCHEDULING

Continue the existing FlowPilot MERN application
located at C:/lobby/flowpilot.

Parts 01–06 cover authentication, frontend,
billing, website management and audit engine.

Implement background audit execution using
node-cron and MongoDB-backed job persistence.

Do not introduce Redis or additional external
infrastructure unless already configured.

1. PRE-IMPLEMENTATION

Inspect existing:

- AGENTS.md
- Website model
- AuditRun model
- Subscription entitlement service
- Audit engine
- docs/AUDIT_SCHEMA_PLAN.md
- Backend application startup
- Frontend website details and audit history

Reuse approved execution-lease fields and
existing database models.

Follow AGENTS.md and obtain approval before
creating entities or adding unapproved model fields.

Do not create duplicate Website or AuditRun models.

If Part 05 or Part 06 is incomplete, report the
missing prerequisite before duplicating functionality.

2. BACKGROUND SCHEDULER

Implement a background scheduler using node-cron.

Run the scheduler every minute to discover
websites whose nextAuditAt is due.

The scheduler must:

- Select eligible active websites.
- Skip paused and deleted websites.
- Skip disabled user accounts.
- Check current subscription entitlements.
- Create durable queued audit runs.
- Prevent duplicate scheduled runs.
- Update nextAuditAt safely.
- Respect subscription audit intervals.
- Support graceful application shutdown.

Calculate scheduling timestamps in UTC.

Use an appropriate database index for due
website discovery.

Do not create one separate cron task for every
website.

Use a centralized scheduler.

3. SUBSCRIPTION SCHEDULE ENFORCEMENT

Enforce the current plan before scheduling and
executing every audit.

FREE:
- Minimum interval of 24 hours.

PRO:
- Minimum interval of 1 hour.

BUSINESS:
- Minimum interval of 15 minutes.
- Higher job execution priority.

Users must not bypass subscription restrictions
through repeated manual audit requests.

Allow a first audit immediately after registering
an eligible website.

Afterward, apply the current plan's permitted
audit frequency.

Recheck subscription eligibility when a queued
job starts because the plan may have changed.

4. MONGODB-BACKED JOB EXECUTION

Reuse AuditRun as the persistent execution record.

Implement an independent background worker
that processes eligible queued runs.

Support lifecycle:

QUEUED -> RUNNING -> COMPLETED

Retryable failures may return to QUEUED.

Terminal failures transition to FAILED.

Use atomic MongoDB operations for job claiming.

Reuse approved execution lease information
to identify the active worker.

Ensure only one worker can claim a particular
run at a time.

Use lease expiration and recovery for interrupted
or crashed workers.

Use lease ownership checks when updating
execution state so obsolete workers cannot
overwrite newer results.

Limit concurrent audit execution.

Prioritize Business-plan jobs when selecting
eligible queued runs.

5. IDEMPOTENCY AND DUPLICATE PREVENTION

Generate a deterministic scheduled run key using
websiteId and the logical scheduled execution time.

Use the existing unique runKey index.

Multiple scheduler instances discovering the
same website must not create duplicate runs.

Ensure the scheduled run is persisted before
advancing the website's nextAuditAt.

Make schedule advancement retry-safe using
appropriate conditional database operations.

Prevent overlapping queued or running audits
for the same website.

Manual requests should support idempotency
and protect against concurrent submissions.

Retries must reuse the same AuditRun record.

Never create duplicate final audit reports.

6. RETRIES AND BACKOFF

Implement bounded retry behavior for:

- Temporary network failures.
- Request timeouts.
- Temporary upstream server errors.
- Other transient audit failures.

Use exponential backoff.

Suggested defaults:

- Maximum attempts: 3.
- Initial backoff: 30 seconds.
- Subsequent retry delays increase exponentially.

Do not repeatedly retry permanent failures
such as invalid URLs or explicit crawler denial.

Record:

- Attempt count.
- Last execution error.
- Retry eligibility.
- Final failure reason.

Reuse existing approved fields wherever possible.

After all attempts fail, mark the run FAILED.

7. MANUAL AUDIT API

Implement:

POST /api/websites/:websiteId/audits/run

Follow existing API conventions.

Requirements:

- Require authentication.
- Verify website ownership.
- Verify website is active.
- Verify current plan eligibility.
- Enforce audit frequency restrictions.
- Prevent duplicate queued or running audits.
- Create a queued audit run.
- Return quickly with HTTP 202 Accepted
  and the audit run identifier.

Do not perform crawling inside the HTTP handler.

Return actionable errors when the website is
paused, already being audited or not yet eligible.

8. WEBSITE SCHEDULE LIFECYCLE

Integrate scheduling with existing website
management operations.

On website creation:
- Make the first audit eligible immediately.

On schedule update:
- Recalculate nextAuditAt according to plan limits.
- Do not bypass audit frequency restrictions.

On website pause or deletion:
- Prevent new scheduled executions.
- Do not dispatch pending ineligible jobs.

On website resume:
- Recalculate eligibility using audit history
  and subscription restrictions.

On audit completion:
- Update lastAuditAt.
- Persist the final run report.
- Maintain a valid next scheduled execution time.

On subscription downgrade:
- Reconcile affected websites and schedules.
- Prevent ineligible queued runs from executing.

9. FRONTEND INTEGRATION

Update existing website detail and audit pages.

Add:

- Run Audit button.
- Next scheduled audit time.
- Current audit status.
- Last successful audit time.
- Queued status indicator.
- Running status indicator.
- Completed and Failed states.
- Retry attempt information where available.
- Audit history refresh.

Disable Run Audit while:

- A request is pending.
- An audit is queued or running.
- The website is paused.
- The plan's audit frequency limit is reached.

Show the next eligible execution time.

Use existing React Query functionality to poll
active audit runs.

Stop polling when the run reaches a terminal
state.

Refresh website statistics and audit report
queries after completion.

Do not display fake execution progress percentages.

10. APPLICATION STARTUP AND ENVIRONMENT

Integrate scheduler and worker startup with the
existing backend startup lifecycle.

Do not start cron jobs in every test process
or HTTP request.

Add only environment variables actually used:

SCHEDULER_ENABLED=true
JOB_MAX_ATTEMPTS=3
JOB_RETRY_DELAY_MS=30000
JOB_CONCURRENCY=2

Use a validated execution lease duration
appropriate for the maximum audit duration.

Update .env.example and environment validation.

No new API keys are required.

Document that continuous background execution
requires a persistent worker process.

Do not assume a serverless HTTP deployment
will execute node-cron continuously.

11. PREPARE FOR AI INTEGRATION

After a successful audit, expose a clean
integration point for Part 08.

The upcoming AI service must receive:

- AuditRun identifier.
- Structured audit report.
- Website identifier.
- Current subscription AI entitlement.

Do not implement AI generation in this part.

An AI failure must not invalidate an otherwise
successfully completed website audit.

12. TESTING

Add focused tests covering:

- Due website discovery.
- Free, Pro and Business schedule restrictions.
- Immediate first audit.
- Paused website exclusion.
- Duplicate scheduled run prevention.
- Concurrent job claiming.
- Execution lease recovery.
- Retry and backoff behavior.
- Maximum attempt enforcement.
- Business queue priority.
- Manual audit authorization.
- Duplicate manual requests.
- Subscription downgrade enforcement.
- Successful audit persistence.

Use controlled time, test databases and mocked
network responses where appropriate.

Perform an end-to-end verification:

Register a real website.
Queue an eligible audit.
Observe background job execution.
Verify the report appears in the dashboard.

Run relevant tests, lint checks and frontend build.

Report genuine failures or unresolved issues.

13. DOCUMENTATION

Update README.md with scheduler and worker
startup instructions.

Update DECISIONS.md with:

- node-cron and MongoDB job persistence choice.
- Idempotency strategy.
- Atomic job claiming.
- Crash recovery.
- Retry policy.
- Subscription scheduling enforcement.
- Hosting limitations.
- Scaling considerations.

Update SECURITY.md with relevant authorization,
concurrency and resource limitation measures.

14. GIT POLICY

Preserve all existing committed and uncommitted
changes.

Do not automatically commit or push unless
explicitly authorized by the user.

Never force-push or commit credentials.

Provide a suggested commit message.

15. COMPLETION REPORT

Report:

- Scheduler implementation.
- Background worker implementation.
- Audit lifecycle.
- Retry and idempotency verification.
- API endpoints.
- Frontend updates.
- Environment variables.
- Test and build results.
- Actual end-to-end verification results.
- Hosting limitations.
- Remaining issues.
- Git status.

Implement Part 07 completely.

Do not start Part 08 automatically.