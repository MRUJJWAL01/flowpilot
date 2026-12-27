# Website audits

## Integration status

Website management, the typed Website model, protected audit API, centralized safe transport, scheduler and Website Details are integrated. The built-in integration is used by default; no external adapter is required.

The engine uses safeHttp.service.js for single-hop public HTTP requests. DNS answers are validated and pinned, reserved destinations and unsafe redirects are rejected, TLS verification remains enabled, and encoded/decoded bodies are bounded. No application authentication credentials are sent.

## Read contract

All routes use /api/v1/websites/:websiteId/audits with live bearer authentication and server-loaded Website ownership. Unknown or foreign websites/audits return 404; archived website history remains readable by its owner.

- GET /: paginated run summaries; page defaults to 1 and limit to 20 (maximum 100).
- GET /latest: latest run, or audit: null when no run exists.
- GET /:auditId: full report for the owned website and audit.

Unknown query fields and malformed identifiers are rejected. Responses use the existing envelopes and disable caching. These endpoints never execute network audits.

## Engine and persistence

Cheerio parses bounded HTML without running scripts or loading assets. The crawler checks robots.txt before each page and redirect target, follows at most five redirects per resource, restricts discovered pages to the resolved homepage origin, limits all HTTP hops to 32 and each audit to six attempted HTML pages and uses at most two concurrent page requests. Robots failures are handled conservatively; no authentication or crawler restriction is bypassed. Discovery excludes assets, fragments, nofollow links and obvious session/action links.

The engine checks HTTP status, HTTPS, title/description presence and heuristic lengths, H1 count, heading order, canonical declarations, indexing directives, image alt attributes, viewport, language, detectable link/control names, structured markup and JSON-LD syntax. Website-level robots/sitemap observations and cross-page duplicate titles/descriptions are included. Broken-link findings cover only the crawl sample.

Only actual HTTP/HTML timing, byte sizes, redirect counts and document counts are reported. No LCP, CLS, INP, rendered-layout validation, WCAG certification or PageSpeed call is claimed. No API key is needed.

New reports use scoring version html-v2; saved html-v1 reports keep their original scores. Scores use SEO 35%, performance 30%, accessibility 20% and best practices 15%. Each category is the percentage of measured checks that pass; unmeasured checks are excluded and reported separately. A category without measured checks scores zero. The rounded weighted sum is clamped to 0–100. Length ranges (title 30–60; description 70–160), HTTP timing (1000 ms), decoded HTML size (300 KiB) and redirect threshold (two) are review heuristics.

AuditRun uses typed subdocuments, never raw HTML or JSON/Mixed blobs. Run keys are scoped to the user and uniquely indexed. Atomic claims have private execution tokens and a bounded lease; stale execution tokens cannot finalize a newer attempt. Retryable failures reuse the same document. Completed reports and website lastAuditAt updates share a short database transaction. Read handlers return saved reports; the manual trigger only queues work. Scheduler, worker and retry behavior are documented in SCHEDULING.md.

Queueing and execution use the persistent Website model and current plan policy. The first audit becomes due immediately after public validation and registration. Crawling never occurs inside the registration/manual-audit handler.

## Development execution

An optional integration override must export Website and a compatible safe single-hop request function. The built-in implementation is backend/src/services/websites/auditIntegration.js.

No override is needed for normal operation.

Leave AUDIT_INTEGRATION_MODULE empty for the built-in integration. No PageSpeed key is used.

```powershell
cd backend
npm.cmd run audit:run -- --user-email owner@example.test --website-id REGISTERED_OBJECT_ID --run-key CLIENT_GENERATED_KEY
npm.cmd run audit:run -- --user-email owner@example.test --audit-id EXISTING_AUDIT_OBJECT_ID --output audit-report.json
```

Use the same run key for a repeated logical request. A key reused for a different website/trigger conflicts. --audit-id resumes an eligible existing run; a completed run is returned without crawling again. Output files are created exclusively so an existing file is not overwritten. This administrative CLI is outside normal HTTP handlers.

## Frontend integration

AuditPanel is mounted in Website Details and the protected report route. It presents real scores, HTTP/HTML metrics, issue filters, paginated history and previous-report selection. Current website timestamps refresh queries even if the first run did not exist when the page opened. A trend appears only with at least two completed measured scores on the current history page.

## Verification

Fixture-based engine, safe HTTP and isolated replica-set tests cover IPv4/IPv6 restrictions, pinning, redirects, body bounds, robots policy, parsing, scoring, persistent website lifecycle and worker execution. CORE_VERIFICATION.md separates these checks from actual public-site/browser/AI results.

Current real-site results and limitations are recorded in CORE_VERIFICATION.md. No fixture report is represented as a genuine public-site result.

References: [Cheerio](https://cheerio.js.org/docs/intro/), [Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309.html), [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

## Background execution

POST /api/v1/websites/:websiteId/audits/run queues an eligible run with a required Idempotency-Key. The scheduler and worker reuse AuditRun and its approved lease fields. Read reports additionally expose createdAt, attemptCount and computed nextRetryAt. No schema columns were added. See [SCHEDULING.md](SCHEDULING.md).
