PART 06 — FLOWPILOT WEBSITE AUDIT ENGINE

Continue the existing FlowPilot MERN application
located at C:/lobby/flowpilot.

Parts 01–05 cover authentication, frontend
foundation, subscription billing and website
management.

Implement a real website audit engine using
Cheerio and the existing safe HTTP request utility.

Preserve existing functionality and architecture.

1. AUDIT RUN DATABASE MODEL

Create an AuditRun Mongoose model containing:

- userId
- websiteId
- runKey
- trigger: MANUAL or SCHEDULED
- status
- startedAt
- completedAt
- durationMs
- attemptCount
- overallScore
- categoryScores
- crawledPages
- issues
- report
- errorMessage
- createdAt
- updatedAt

Supported statuses:

- QUEUED
- RUNNING
- COMPLETED
- FAILED

Add indexes for website run history, run status
and unique runKey.

Each logical audit run must have a unique runKey.

Ensure retrying the same run does not create
duplicate audit reports.

Define the run lifecycle so Part 07 can add
background scheduling and atomic job claiming.

2. AUDIT ENGINE ARCHITECTURE

Create a maintainable audit feature using the
existing backend architecture.

Separate responsibilities for:

- Website crawling.
- HTML analysis.
- Technical SEO analysis.
- Performance measurements.
- Accessibility checks.
- Score calculation.
- Report generation.
- Audit persistence.

Use Cheerio for parsing HTML.

Reuse the safe HTTP utility implemented in Part 05.

Do not use Puppeteer, Playwright or a heavy browser
automation dependency unless already necessary
for existing functionality.

3. WEBSITE CRAWLER

Audit the registered homepage and up to five
additional internal pages.

Maximum crawl scope: six pages per audit.

Implement:

- Internal link discovery.
- URL normalization.
- Duplicate URL removal.
- HTTP redirect handling.
- Request timeout.
- Response size limits.
- Bounded crawl concurrency.
- Clear FlowPilotBot User-Agent.
- Controlled error handling.

Only crawl links within the validated website
origin after homepage redirects are resolved.

Do not crawl external websites.

Ignore non-HTML assets, mailto links, tel links,
fragment-only links and unsupported protocols.

Respect robots.txt before fetching crawl pages.

Do not bypass anti-bot restrictions, authentication
requirements or crawler access restrictions.

All requests, including redirects, robots.txt and
sitemap.xml, must use the existing SSRF-protected
HTTP request utility.

4. TECHNICAL SEO CHECKS

Analyze each successfully crawled HTML page for:

- HTTP response status.
- HTTPS usage.
- Page title presence and length.
- Meta description presence and length.
- H1 presence and count.
- Heading structure.
- Canonical URL.
- Meta robots directives.
- Internal links.
- A bounded sample of broken internal links.
- Image alt attributes.
- Structured data and schema.org markup.
- Viewport meta tag.
- HTML language attribute.

Check and report website-level:

- robots.txt availability.
- sitemap.xml availability.

Detect invalid JSON-LD without crashing.

Avoid unsupported SEO claims or fake measurements.

5. PERFORMANCE CHECKS

Measure:

- HTTP response time.
- Downloaded HTML size.
- Script count.
- Stylesheet count.
- Image count.
- Observed redirect count.
- Compression headers, when available.

Clearly describe these as HTTP and HTML-based
performance indicators.

Do not claim to measure real Core Web Vitals
such as LCP, CLS or INP without a valid source.

Google PageSpeed Insights is optional.

The entire audit engine must work without a
PageSpeed API key.

6. ACCESSIBILITY AND CONTENT CHECKS

Implement basic checks for:

- Missing image alt attributes.
- Missing document language.
- Missing page title.
- Missing or inconsistent heading structure.
- Empty link text.
- Unlabeled form controls where detectable.
- Missing meta descriptions.
- Duplicate page titles across crawled pages.
- Duplicate meta descriptions across crawled pages.

Clearly identify accessibility results as limited
automated HTML checks, not WCAG certification.

7. AUDIT SCORING SYSTEM

Generate category scores between 0 and 100.

Use these suggested weights:

- SEO: 35%
- Performance: 30%
- Accessibility: 20%
- Best Practices: 15%

Calculate the overall score using the weighted
category scores.

Implement deterministic scoring rules.

Ensure scores remain within the 0–100 range.

Distinguish passed, failed and unmeasured checks.

Do not count unavailable measurements as passed.

Document scoring rules and limitations in
DECISIONS.md.

8. STRUCTURED AUDIT REPORT

Generate a structured JSON report containing:

- Website URL.
- Audit date.
- Overall score.
- Category scores.
- Total crawled pages.
- Successful and failed page counts.
- Per-page metrics.
- Passed checks.
- Failed checks.
- Issues grouped by category.
- Audit limitations.

Each issue should contain:

- code
- category
- severity: HIGH, MEDIUM or LOW
- title
- description
- affectedPage
- evidence
- recommendation

Recommendations in this part should be
deterministic audit recommendations.

AI-generated recommendations will be implemented
in Part 08.

Do not store raw HTML unnecessarily.

9. AUDIT SERVICE AND FAILURE HANDLING

Implement a reusable audit service that accepts
an existing AuditRun identifier.

Responsibilities:

- Load the associated website.
- Verify website status and ownership context.
- Execute crawling.
- Analyze pages.
- Calculate scores.
- Persist the final report.
- Record execution duration.
- Update website lastAuditAt after success.

Classify failures:

- Website unavailable.
- DNS or connection failure.
- Request timeout.
- Crawler blocked.
- Robots.txt restriction.
- Invalid or unsupported content.
- Unexpected audit error.

Handle individual page failures without crashing
the entire audit.

If the homepage cannot be audited successfully,
mark the run FAILED with a meaningful reason.

Prepare retryable failure information for Part 07.

Do not implement the full background scheduler
in this part.

Do not execute long-running audits inside normal
HTTP request handlers.

10. AUDIT API ENDPOINTS

Implement authenticated read endpoints following
existing routing conventions:

GET /api/websites/:websiteId/audits

GET /api/websites/:websiteId/audits/:auditId

GET /api/websites/:websiteId/audits/latest

Support run-history pagination.

Enforce website and audit ownership.

Never expose another user's audit reports.

Provide an internal development command or script
that can create and execute an audit run against
an existing registered website.

Manual audit triggering and background execution
will be completed in Part 07.

11. FRONTEND AUDIT REPORT

Integrate the audit report into the existing
Website Details page.

Add:

- Overall audit score.
- Category score display.
- Audit status.
- Audit date.
- Pages crawled.
- Response time.
- HTTPS status.
- SEO issues.
- Performance issues.
- Accessibility issues.
- Severity filters.
- Audit history table.
- Individual audit report view.

Show meaningful empty states when no audit exists.

Show clear error states for failed runs.

Do not display fabricated audit scores.

Reuse existing UI components and layout.

12. ENVIRONMENT VARIABLES

No new paid API or API key is required.

Use existing environment configuration or add
only necessary variables:

AUDIT_TIMEOUT_MS=15000
AUDIT_MAX_PAGES=6
AUDIT_USER_AGENT=FlowPilotBot/1.0

Optional:

PAGESPEED_API_KEY=

If PageSpeed integration is not implemented,
do not make its key mandatory.

Update .env.example and environment validation
only for variables actually used.

13. TESTING AND VERIFICATION

Add focused tests for:

- HTML parsing.
- Title and meta description checks.
- Heading analysis.
- Missing image alt text.
- Structured data detection.
- Internal link normalization.
- Robots.txt restrictions.
- Maximum crawl page limit.
- Score calculation.
- Audit failure handling.
- Duplicate run prevention.
- Report ownership authorization.

Use local HTML fixtures and mocked HTTP responses.

Execute real audit verification against at least
two existing, publicly accessible websites where
network access and crawler permission allow.

Save actual audit results and report the tested
URLs and observed outcomes.

Never manufacture successful test results.

Run relevant backend tests and frontend build.

14. DOCUMENTATION

Update README.md with audit execution instructions.

Update DECISIONS.md with:

- Cheerio choice.
- Audit crawl scope.
- Scoring methodology.
- Performance measurement limitations.
- PageSpeed integration decision.

Update SECURITY.md with:

- SSRF protection.
- Request limits.
- Crawler restrictions.
- Known audit limitations.

15. GIT POLICY

Preserve existing uncommitted changes.

Do not automatically commit or push without
explicit user authorization.

Never commit secrets, environment files or
generated sensitive data.

Provide a suggested commit message.

16. COMPLETION REPORT

Provide:

- Audit checks implemented.
- Database models.
- API endpoints.
- Frontend updates.
- Environment variables.
- Real website verification results.
- Tests and build status.
- Pending scheduler integration.
- Known limitations.
- Git status.

Implement Part 06 completely.

Do not start Part 07 automatically.