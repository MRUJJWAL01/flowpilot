# Website audits

## Integration status

The audit engine, approved AuditRun persistence and read API are implemented independently of website registration. The user is providing the existing Website model, safe HTTP utility and Website Details page. Those files are still absent from this checkout. No replacement Website model, unrestricted HTTP fallback or background scheduler is introduced.

The engine accepts the application's SSRF-safe single-hop HTTP adapter. It must validate public IPv4/IPv6 destinations and DNS answers, pin validated DNS results to the connection, reject private/reserved destinations on every request, enforce timeout and encoded/decoded size limits, preserve redirect responses, verify TLS and send no cookies or authorization credentials. It returns body, statusCode, headers, URL and measured transfer metadata. Transport integration and real-site verification remain pending those files.

## Read contract

All routes use /api/v1/websites/:websiteId/audits and live bearer authentication. Website ownership is loaded from the existing Website model; absence of that module returns 503 WEBSITE_MODULE_UNAVAILABLE. Another owner's website or audit returns 404.

- GET /: paginated run summaries; page defaults to 1 and limit to 20 (maximum 100).
- GET /latest: latest run, or audit: null when no run exists.
- GET /:auditId: full report for the owned website and audit.

Unknown query fields and malformed identifiers are rejected. Responses use the existing envelopes and disable caching. These endpoints never execute network audits.

## Engine and persistence

Cheerio parses bounded HTML without running scripts or loading assets. The crawler checks robots.txt before each page and redirect target, follows at most five redirects per resource, restricts discovered pages to the resolved homepage origin, limits each audit to six attempted HTML pages and uses at most two concurrent page requests. Robots failures are handled conservatively; no authentication or crawler restriction is bypassed. Discovery excludes assets, fragments, nofollow links and obvious session/action links.

The engine checks HTTP status, HTTPS, title/description presence and heuristic lengths, H1 count, heading order, canonical declarations, indexing directives, image alt attributes, viewport, language, detectable link/control names, structured markup and JSON-LD syntax. Website-level robots/sitemap observations and cross-page duplicate titles/descriptions are included. Broken-link findings cover only the crawl sample.

Only actual HTTP/HTML timing, byte sizes, redirect counts and document counts are reported. No LCP, CLS, INP, rendered-layout validation, WCAG certification or PageSpeed call is claimed. No API key is needed.

Scores use SEO 35%, performance 30%, accessibility 20% and best practices 15%. Each category is the percentage of measured checks that pass; unmeasured checks are excluded and reported separately. A category without measured checks scores zero. The rounded weighted sum is clamped to 0–100. Length ranges (title 30–60; description 70–160), HTTP timing (1000 ms), decoded HTML size (300 KiB) and redirect threshold (two) are review heuristics.

AuditRun uses typed subdocuments, never raw HTML or JSON/Mixed blobs. Run keys are scoped to the user and uniquely indexed. Atomic claims have private execution tokens and a bounded lease; stale execution tokens cannot finalize a newer attempt. Retryable failures reuse the same document. Completed reports and website lastAuditAt updates share a short database transaction. Read handlers return saved reports; the manual trigger only queues work. Scheduler, worker and retry behavior are documented in SCHEDULING.md.

Run queueing receives a server-loaded website record and checks its owner/status. Execution independently loads the website and checks the account. The existing website integration must bind its actual model and safe request adapter before audits can run against external sites.

## Development execution

The existing integration module exports the actual Website model and its SSRF-safe single-hop request adapter:
```js
export { Website } from 'the-existing-website-model'
export { safeHttpRequest as request } from 'the-existing-safe-http-utility'
```

These import paths must be replaced with the supplied implementation's actual paths. No adapter stub or unsafe HTTP implementation is installed.

Set AUDIT_INTEGRATION_MODULE in backend/.env to that module's path relative to backend. No PageSpeed or other API key is consumed.

```powershell
cd backend
npm.cmd run audit:run -- --user-email owner@example.test --website-id REGISTERED_OBJECT_ID --run-key CLIENT_GENERATED_KEY
npm.cmd run audit:run -- --user-email owner@example.test --audit-id EXISTING_AUDIT_OBJECT_ID --output audit-report.json
```

Use the same run key for a repeated logical request. A key reused for a different website/trigger conflicts. --audit-id resumes an eligible existing run; a completed run is returned without crawling again. Output files are created exclusively so an existing file is not overwritten. This administrative CLI is outside normal HTTP handlers.

## Frontend integration

frontend/src/features/audit/components/AuditPanel.jsx provides latest report, category/overall scores, actual page metrics, severity filtering, history pagination, individual-report selection and loading/empty/error states. It uses the existing authenticated API client and user-scoped query cache. Mount it with the existing registered website ID inside the supplied Website Details page. No replacement details route or nonfunctional navigation entry is exposed while that page is missing.

## Verification

Fixture-based engine tests and isolated MongoDB tests cover parsing, length/heading/alt checks, JSON-LD, link scope, robots restrictions, redirects, six-page bounds, individual failures, scoring, duplicate runs and atomic execution claims. Read API tests use real authentication/AuditRun persistence with a mocked website-ownership adapter. The report component has focused UI tests. These establish local behavior, not live website transport safety or completed Website Details integration.

No external website audit results are claimed. Two real-site runs must use the supplied safe HTTP implementation after integration. HTTP SSRF protection and the transaction that updates the actual Website.lastAuditAt remain integration checks.

References: [Cheerio](https://cheerio.js.org/docs/intro/), [Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309.html), [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

## Background execution

POST /api/v1/websites/:websiteId/audits/run queues an eligible run with a required Idempotency-Key. The scheduler and worker reuse AuditRun and its approved lease fields. Read reports additionally expose createdAt, attemptCount and computed nextRetryAt. No schema columns were added. See [SCHEDULING.md](SCHEDULING.md).
