# Website management contract

Website schema approved by the user on 2026-12-27; see WEBSITE_SCHEMA_PLAN.md. All routes are under /api/v1/websites, require live authentication and return the existing API envelope. Mutations require the trusted Origin and X-FlowPilot-CSRF: 1 headers.

- GET /: page/limit, optional search/status. Lightweight websites, current allowance and pagination metadata.
- POST /: name, url, auditIntervalMinutes; Idempotency-Key required. Public HTTP validation precedes an atomic capacity-checked insert. Returns 202 with data.websiteId and data.accepted=true. Matching retries replay the receipt; conflicting payload reuse returns 409. Initial audit is due immediately.
- GET /:websiteId: owned website and current plan; audit summaries are fetched through the existing audit endpoints.
- PATCH /:websiteId: at least one of name, url, auditIntervalMinutes. URL changes require fresh public HTTP validation and preserve prior reports. An active audit prevents URL changes. Schedule changes cannot bypass the last audit interval.
- PATCH /:websiteId/status: status ACTIVE or PAUSED. Resume validates capacity and current frequency; pause prevents new execution.
- DELETE /:websiteId: archives as DELETED, preserves reports and creation receipts. Repeat delete succeeds.

Existing /:websiteId/audits endpoints remain unchanged. Deleted records remain owner-readable through audit history; management listings omit archived records. Current active websites count against capacity. Paused records remain subject to create rate limits; upgrades require explicit resume. Downgrades retain oldest active websites and pause excess records.

Errors: 400 validation/unsafe/unreachable URL; 401 authentication; 403 plan restriction; 404 unknown/foreign website; 409 duplicate URL, conflicting key or active audit; 429 request/frequency limit; 503 temporary dependency failure. No caller-owned permission fields are accepted. No microservice gateway or permission catalog exists in this MERN application; existing live ownership/role middleware is reused.
