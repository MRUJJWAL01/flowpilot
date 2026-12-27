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

HTML analysis runs in disposable Node workers with a five-second page deadline and bounded V8 heap/stack. Time, memory and cancellation failures are saved as explicit failures; network deadlines do not rely on interrupting synchronous parser work.

The basic crawl reports actual HTTP/HTML timing, byte sizes, redirect counts and document counts. A separate background phase adds available official PageSpeed lab and CrUX field measurements. FlowPilot does not claim WCAG certification or full rendered-site validation.

New reports use scoring version html-v2; saved html-v1 reports keep their original scores. Scores use SEO 35%, performance 30%, accessibility 20% and best practices 15%. Each category is the percentage of measured checks that pass; unmeasured checks are excluded and reported separately. A category without measured checks scores zero. The rounded weighted sum is clamped to 0–100. Length ranges (title 30–60; description 70–160), HTTP timing (1000 ms), decoded HTML size (300 KiB) and redirect threshold (two) are review heuristics.

AuditRun uses typed subdocuments, never raw HTML or JSON/Mixed blobs. Run keys are scoped to the user and uniquely indexed. Atomic claims have private execution tokens and a bounded lease; stale execution tokens cannot finalize a newer attempt. Retryable failures reuse the same document. Completed reports and website lastAuditAt updates share a short database transaction. Read handlers return saved reports; the manual trigger only queues work. Scheduler, worker and retry behavior are documented in SCHEDULING.md.

Queueing and execution use the persistent Website model and current plan policy. The first audit becomes due immediately after public validation and registration. Crawling never occurs inside the registration/manual-audit handler.

## Development execution

An optional integration override must export Website and a compatible safe single-hop request function. The built-in implementation is backend/src/services/websites/auditIntegration.js.

No override is needed for normal operation.

Leave AUDIT_INTEGRATION_MODULE empty for the built-in integration. Google configuration is documented below.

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


## PageSpeed and Core Web Vitals

Approved optional AuditRun.performance stores device-specific Lighthouse categories, bounded diagnostics, lab metrics, CrUX p75 metrics, availability, timestamps and retry metadata. No raw provider JSON or duplicate report collection is stored. Existing report endpoints return performance or null for historical reports; private leases are excluded. See PERFORMANCE_SCHEMA_PLAN.md for exact fields and indexes.

PAGESPEED_ENABLED defaults true, PAGESPEED_API_KEY is optional, PAGESPEED_TIMEOUT_MS defaults 60000 (1000-120000), and CRUX_API_KEY optionally enables direct field-data fallback. Only the homepage is requested for mobile/desktop. Google work starts after successful crawl persistence, uses the existing worker, and has three maximum attempts with backoff; a failure leaves the basic audit COMPLETED. Recent same-owner/site/URL results may be reused for one hour without altering measurement timestamps.

The report separates FlowPilot health, Lighthouse simulated lab scores and CrUX real-user measurements. LCP/FCP/Speed Index/TBT/available TTFB are in ms; CLS is unitless. INP comes only from field data. Field data identifies page/origin, source, device, p75 and available collection dates. Missing data never appears as a score of zero or a passing assessment. LCP/CLS are required for assessment; missing INP follows Google's documented exception. Direct CrUX 404 means insufficient traffic. PSI field data has no invented collection window.

The existing report component polls while performance is PENDING/PROCESSING, retains partial results and stops polling at terminal state. AI waits for terminal performance and receives bounded structured observations. Existing completed AI results and historical scores are preserved. Tests use explicitly controlled fixtures; live evidence and manual quota gates are in PERFORMANCE_VERIFICATION.md.


## Severity and history

Saved issues retain HIGH/MEDIUM/LOW severity, affected page, evidence and deterministic recommendation. The report lists important findings first without changing stored order or claiming critical security issues. Google diagnostics and non-good field measurements expose the same priorities used for AI grounding.

Compare audits expands within the existing report/history area. It requests at most 20 already-saved completed reports through existing owner-protected detail endpoints, reuses their query cache and plots only health scores from the same URL/scoring version. Prior/latest Lighthouse and CrUX values require compatible method/device/source/scope/p75/units; original dates, reused observations and available collection windows remain explicit. Missing or failed measurements never become zero or invented improvement. No extra API, report collection or chart dependency was introduced.


Public website compatibility includes DNS64/NAT64 networks: 64:ff9b::/96 addresses are checked against their embedded IPv4 and retained for pinned transport only when public. SPA HTML fallbacks returned at /robots.txt no longer prevent registration or basic audits; parseable rules are still enforced, and the report marks the robots file unavailable rather than awarding a pass. Private destinations, unsafe redirects and explicit crawler denial remain blocked.

Verification on 2026-12-28: backend lint and 98 focused tests across safe HTTP, website management, auditing, scheduling and Google-provider files passed. The reported public website passed the actual registration validator and a bounded one-page HTML audit with one successful page, zero failed pages and a 68/100 HTML score. No website record was created by that direct validator/engine check, and no Google or AI generation was invoked. Its HTML robots fallback remains a visible best-practices finding.
