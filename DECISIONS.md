# Architecture decisions

Last reviewed: 2026-12-27.

## Independent JavaScript applications

React/Vite provides a focused single-page frontend; Express owns the API. Separate package manifests, lockfiles and environment files allow independent development and dependency lifecycles within one repository. There is no root npm workspace, TypeScript migration or server-rendering framework.

Controllers remain thin. Services own business rules, models own persistence/indexes and providers isolate external transports. app.js is importable without database/network startup; server.js owns infrastructure and process lifecycle.

## MongoDB and authentication persistence

User and RefreshSession are explicit Mongoose models with typed fields, timestamps, email uniqueness and session expiry/revocation indexes. No arbitrary JSON/Mixed columns are used. Billing uses the separately approved Subscription and BillingEvent models; authentication remains limited to User and RefreshSession.

Required indexes are created additively through npm run db:indexes before production traffic. DB_ENSURE_INDEXES defaults to false in production and true locally; explicit true enables startup creation and fails startup on errors. No existing index is dropped through syncIndexes.

Authentication supports standalone MongoDB. Its security-critical transitions use single-document compare-and-set operations. authVersion on User is the authoritative invalidation boundary; cleanup of older session documents can safely lag.

## Registration and login retries

Authentication deliberately uses only User and RefreshSession. No separate request ledger or additional persistence model is needed for the current business requirements.

Registration relies on the database unique index for normalized email. Concurrent requests can create at most one account; subsequent requests return 409 EMAIL_ALREADY_REGISTERED rather than replaying the original response. If the first response is lost, the account may already exist: the user should try login. If account creation succeeds but session issuance fails, the API returns 503 REGISTRATION_SESSION_FAILED with an instruction to log in; it does not delete the account.

Login creates an independent session for every successful explicit request. If its response is lost and the user retries, another session can be created. An unused session remains until expiry or revocation; logout-all invalidates all older sessions. Neither registration nor login promises response replay or exactly-once session issuance.

Neither operation is automatically retried by the backend or frontend. Account forms use pending states plus an immediate submission guard, preserve input after errors and have no retry interceptor for these operations. The query client also disables mutation retries.

This is an explicit exception to general create-request idempotency. Additional persistence requires a clear business requirement and approval; payment/webhook idempotency remains a separate requirement when those features exist.

## Password storage

bcrypt is reused from the existing stack, with asynchronous operations and 12 rounds by default. New passwords require at least 10 characters and no arbitrary composition rules. Input is not trimmed or transformed; passwords over 72 UTF-8 bytes are rejected instead of silently truncated.

A cached dummy bcrypt hash supports comparable verification work for nonexistent login accounts. It is generated from random test-independent input rather than being an account credential. Native bcrypt was verified locally.

## Access and refresh tokens

Access JWTs are returned in JSON and retained only in frontend memory. Refresh JWTs remain in an HttpOnly host-only cookie; only their SHA-256 hashes are stored. Tokens have distinct secrets/audiences, explicit HS256 restrictions, issuer verification, purpose claims, expiry and random identifiers.

One RefreshSession document represents a device/login family. Refresh expiry is bounded by its original absolute deadline, so rotation does not extend sessions indefinitely. Cookie lifetime uses the remaining session lifetime.

A successful rotation atomically matches identity, current hash, expected counter, authVersion, expiry and revocation state. A valid signed stale token revokes the family. Malformed/forged tokens and mismatched user/session identities do not revoke unrelated sessions.

Strict replay policy means simultaneous refreshes can revoke a session after one wins the rotation. The frontend serializes cookie-changing work, shares a single refresh promise per tab and uses Web Locks across supported browser tabs. BroadcastChannel carries credential-free account events. Without reliable cross-tab locking, concurrent tabs can still encounter replay rejection; backend replay protection remains unchanged.

## Live authorization and invalidation

Each protected request reads the current user and session, uses the database role and rejects disabled accounts, expired/revoked sessions and stale authVersion values. This immediately invalidates access tokens after logout or account changes.

These lookups cost more than fully stateless JWT authorization. Future scaling may use carefully invalidated caches, but must retain current revocation/account-status guarantees. No such cache exists now.

Logout revokes only the identified family and is safe to repeat. Logout-all, password change/reset and disabling increment authVersion. Session cleanup uses authVersion less than the new value, so delayed cleanup cannot revoke newer logins.

Profile updates allow name only. Administrative status changes apply only to USER accounts, are idempotent for identical desired states and cannot modify ADMIN accounts or the current administrator.

## Password reset atomicity

Reset tokens use 32 cryptographically random bytes, hashed storage and expiring credentials. Links use trusted frontend configuration and a URL fragment. Forgot-password does not expose account existence.

Reset consumption matches the expected hash, expiry, active status and authVersion in one conditional update that clears the token and increments the version. Concurrent reset requests cannot both succeed. Password changes similarly match the expected stored hash/version and clear pending recovery credentials.

## Cookies, CORS and CSRF

Cookies are HttpOnly, scoped to /api/v1/auth, SameSite=Lax by default and Secure in production. SameSite=None requires HTTPS. Clearing uses matching cookie scope/options.

State-changing account endpoints require X-FlowPilot-CSRF: 1, explicit trusted browser origins and JSON for body-bearing requests. CORS permits only approved origins/headers and never wildcard credentials. The custom header, origin checks and content-type checks work together; CORS/SameSite alone are not treated as complete CSRF defenses.

Same-origin API proxying is preferred for deployment because browser third-party cookie restrictions can block otherwise correct cross-site cookies. Production proxy/HTTPS infrastructure is not configured here.

## Email provider boundary

Authentication uses an email interface independent of the transport. The implemented console provider is an explicitly enabled development transport and does not deliver mail. Reset links are never returned in public responses or normal structured logs; optional console output is disallowed in production.

A real email delivery adapter remains required for production recovery. Provider failures retain generic public forgot-password behavior and produce sanitized internal failure logs.

## Logging and abuse controls

Pino serializes only request method/path/status/duration/ID, excludes query strings/bodies/headers and redacts authentication/reset/hash/secret fields. Meaningful services and infrastructure operations use sanitized info/error logs. Browser logging allows only status/code/requestId metadata.

General and endpoint/account-specific rate limits are process-local and configurable. Failed login attempts have separate IP/account controls; forgot-password adds a short account cooldown. Multiple replicas need shared rate-limit policy; Redis was not introduced.

## Testing and remaining infrastructure

Vitest/Supertest tests use actual disposable MongoDB for indexes, refresh/reset races, account status, admin behavior and entry points. Test URIs are restricted to named loopback test databases; production URIs are never used. MongoDB 7.0.14 is pinned for compatibility with this Windows environment after the package's default binary failed to start.

A centralized node-cron scheduler and MongoDB AuditRun records provide the working durable queue. The previously installed Agenda packages remain unused; no framework migration or Redis was introduced. Real public-site audits run through the safe HTTP adapter. OpenRouter calls are attempted only for eligible accounts; provider availability remains an external dependency. Mock billing never moves money. Plan constants remain immutable backend policy and prices use integer paisa.

Real email delivery, hosted deployment, remote CI and broader production infrastructure verification remain outstanding. A stopped/sleeping backend cannot perform continuous scheduled work.

## Frontend session ownership and requests

One module owns the session snapshot and promise coordination; AuthContext subscribes with useSyncExternalStore. This avoids duplicate user authorities and StrictMode initialization requests. INITIALIZING prevents private content or sign-in flashes, ERROR permits explicit network recovery, and a successful current-user response establishes authorization state.

Session generations advance on sign-out/account switching. Requests capture their generation, and late responses cannot restore credentials or update another account's interface. Sign-out cancels and removes private query data. The API client refuses absolute request destinations before network dispatch, preventing bearer credentials from being forwarded to arbitrary hosts.

The authentication transport has no automatic refresh/retry interceptor. The general client renews only ACCESS_TOKEN_EXPIRED/401, shares concurrent renewals and replays each eligible request once. Safe reads qualify; mutations explicitly opt in only when that error establishes rejection in authentication middleware before domain work. Ambiguous network failures are never replayed.

## Browser coordination and failed sign-out

An exclusive Web Lock serializes browser cookie-changing operations before requests are sent. Pending acquisition is bounded by the configured API timeout so a suspended tab cannot leave the interface waiting indefinitely. Denial before acquisition falls back to the local queue; failed work after acquisition is never retried through that fallback. BroadcastChannel shares only event types and ephemeral sender IDs; receiving tabs verify their own user rather than receiving credentials. Without Web Locks there is only per-tab serialization, and without BroadcastChannel there are no immediate cross-tab notifications. These browser limitations do not weaken server replay or live-status checks.

Web Locks require a supported secure context. See the [Web Locks documentation](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) and [Broadcast Channel documentation](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API). A same-origin HTTPS API proxy remains the preferred production topology; Vite's proxy is development-only.

Local sign-out is immediate, while server revocation is confirmed separately. On failure, a visible notice and explicit retry remain available; the client cannot clear an HttpOnly cookie itself. A browser reload after failed revocation may restore a still-valid server session. An expired access credential may be renewed solely to finish logout-all without restoring authenticated UI.

## Forms and interface primitives

React Hook Form and Zod provide consistent field validation, backend error mapping and pending-state handling. Constraints match the backend, including Unicode names, normalized email and bcrypt's UTF-8 byte ceiling. Password confirmation is frontend-only, and read-only email never enters profile payloads.

The light design system uses centralized Tailwind color tokens, shared controls, semantic navigation and an original SVG brand icon. Desktop navigation exposes only implemented routes; mobile navigation and confirmations use native dialog with an explicit Tab loop, Escape handling and focus restoration. The keyboard loop was added after live Chrome verification exposed focus leaving the last dialog action.

Larger route pages load lazily and validation dependencies have a separate build chunk. No component framework, global state library or persistent authentication cache was added. Frontend unit tests use controlled API mocks; separate Chrome verification exercises the actual backend and isolated MongoDB.

## Core billing

Local mock checkout satisfies the development flow without external credentials or real payments. The UI labels mock pricing, simulation controls and absence of automatic renewal. Razorpay Test Mode is the supported external subscription provider; mock behavior remains separate and unchanged.

Subscription has one unique userId record and a revision. BillingEvent doubles as an event/command receipt ledger, avoiding a third persistence model. Its provider/event identifier uniquely scopes each client-generated key to user and command. All monetary values are integer paisa, currency INR; fields are typed and contain no card data or arbitrary JSON. No authentication columns changed.

Subscription changes, checkout consumption and typed response receipts commit in one MongoDB transaction. Replica-set support is therefore required for billing writes and was explicitly approved. Authentication/Free reads still work on standalone MongoDB. The driver may retry transient transactions, but callbacks have no external side effects. Browser/network mutations are not automatically retried; explicit retries retain their command key while the page remains open. Reload loses the in-memory key, so checkout completion is also deduplicated by checkout ownership/identity and outcome.

Matching command retries replay the original response, including after later plan changes; the current-subscription read is authoritative for current access. A conflicting key/payload or a changed terminal checkout outcome returns 409. A checkout captures the subscription revision, so stale completions cannot overwrite newer changes. Transactions roll back both the state update and receipt on failure. Receipts are not TTL-deleted; retention/archival needs an explicit future policy.

Successful mock checkout starts one calendar month of access, without automatic renewal, proration or a real charge. Upgrade/downgrade and cancellation take effect immediately; failed/cancelled checkout preserves prior access. Missing, expired, pending or past-due paid state resolves to Free. No browser redirect can activate a plan. External mock events are rejected. The independent Razorpay endpoint verifies its raw-body signature and authoritative provider state.

Entitlement helpers reuse PLANS for active website capacity, intervals, AI and queue priority. Website creation/resume uses short replica-set transactions and a conditional write to the existing User.updatedAt field to serialize owner capacity decisions; authVersion is unchanged. Downgrades retain the oldest allowed active records, pause excess records without deleting reports and raise incompatible intervals. Billing reconciliation, website/dashboard reads, due discovery and dispatch apply current effective entitlements. Upgrades permit explicit resume rather than silently reactivating user-paused sites.

## Website audit engine

Cheerio reuses the existing HTML parser dependency without a browser engine, script execution or asset loading. Separate modules own extraction, SEO, accessibility, HTTP/HTML performance checks, scoring, crawling, report assembly and persistence. The crawler uses only an injected SSRF-safe single-hop transport; there is no unrestricted network fallback.

At most six HTML page attempts are made, with at most two concurrent page requests, five redirects per resource, bounded body sizes and a 120-second run budget. Crawl links stay within the resolved homepage origin. robots.txt is checked before fetching page/redirect targets; explicit restrictions and unreachable policies fail conservatively; malformed responses retain their parseable rules. Crawl-delay is observed, obvious action/session links and nofollow links are excluded, and individual internal-page failures remain visible without discarding a successful homepage audit.

Current scoring version html-v2, and historical html-v1, use equal-weight measured checks within each category, then SEO 35%, performance 30%, accessibility 20% and best practices 15%. Unmeasured checks are excluded from the category denominator and reported separately; a category with none scores zero. Overall scores are rounded and clamped. Title/description lengths, HTML size, response time, redirect chains and heading recommendations are documented heuristics. Metrics do not establish search rankings, Core Web Vitals or WCAG compliance. These HTML scores remain independent of the separately stored Lighthouse and CrUX measurements described below.

AuditRun uses approved typed fields/subdocuments and stores no raw HTML or JSON/Mixed blob. User-scoped unique run keys make retries durable. Atomic claims use private execution tokens and expiring leases, with bounded retry counts. Stale executors cannot overwrite a newer claim. Final report and Website.lastAuditAt persistence use one short transaction outside crawling.

The approved Website model and built-in safe HTTP adapter complete the prior missing integration. The Website Details page mounts AuditPanel with current settings and entitlements. An optional AUDIT_INTEGRATION_MODULE override remains compatible. Existing AuditRun reports and four-category scores remain readable.

## Persistent audit scheduling

One UTC node-cron task discovers due websites every minute. AuditRun stores the durable queue; no Redis, new entity or field is needed. A unique partial websiteId index prevents simultaneous QUEUED/RUNNING rows. Scheduled keys identify the website and logical due timestamp. Manual requests use an owner-scoped client key and replay the original 202 receipt; conflicting reuse returns 409. Queue insertion and conditional schedule advancement share a short MongoDB transaction.

Workers claim with an atomic token/lease update and finalize only while the token and lease remain valid. Expired executions can be reclaimed, and exhausted executions become terminal. Classified transient failures return to QUEUED with exponential backoff, derived from completedAt and attemptCount. Permanent and unexpected failures do not automatically retry. JOB_MAX_ATTEMPTS counts total attempts, including crash recovery.

Current account, ownership, website status, active capacity and audit interval are checked before dispatch and again before saving. Website lifecycle transactions recalculate due time using prior runs and lastAuditAt; pause/resume, edits and manual requests cannot reset the frequency limit. URL edits require public revalidation and wait until active execution finishes. Business jobs receive current-plan priority.

The process must stay alive. Concurrency is per process; multiple instances share MongoDB claims but increase aggregate concurrency. Candidate discovery is bounded to 100 per pass and missed schedules collapse into one current run rather than historical catch-up. Larger installations need indexed cursor discovery and measured fairness. Real-site verification is recorded separately from local fixtures in CORE_VERIFICATION.md.

## AI analysis and account dashboards

OpenRouter uses a configurable free model and the existing Axios client. Only sanitized structured findings, measured numeric metrics and scores are sent. Strict JSON output and local Zod validation bind every recommendation to a saved finding/page; source evidence, problem and priority override generated equivalents. This limits unsupported claims but cannot prove every generated suggestion correct. No model tools or website modifications are enabled.

The approved typed AuditRun.ai subdocument separates AI state from the completed audit. Atomic token/lease claims, bounded retries and durable owner-scoped retry keys prevent duplicate saved results. Provider timeouts may still represent accepted upstream inference, so exactly-once external requests are not claimed. Free downgrades preserve historical results while backend reads/generation enforce the current entitlement.

The shared worker bounds combined audit/AI concurrency and retains current Business priority. Completed paid reports missing AI state can be recovered in bounded polling. Missing credentials produce a configuration error without preventing application startup.

Dashboards aggregate real owner-scoped audits, latest completed website scores and current plan limits. Website counts come from the actual Website collection; absent schedule timestamps are null. Admin plan filtering uses effective subscription state and explicitly projected public account fields. Existing policy disallows changing administrative accounts, protecting self-access and the last administrator. No unrestricted role editor is introduced.

At 10,000 users, bounded single-process crawl concurrency and repeated due/AI discovery are likely bottlenecks before any scaling guarantee can be made. Large report aggregations and global subscription-priority scans also need measurement, indexed cursors and fair queue selection. A dedicated worker deployment, bounded report retention and shared request quotas would require load evidence and business decisions. Render Free sleep prevents continuous execution; the prepared configuration is for demonstrations, not a 24/7 production guarantee.

## Razorpay recurring billing

Stripe was reserved rather than implemented. Its unused SDK/configuration were removed; old environment entries are ignored and historical provider records are retained. BILLING_PROVIDER alone selects mock or razorpay. Stripe currently documents invitation-only onboarding for India ([official status](https://support.stripe.com/questions/stripe-accounts-are-invite-only-in-india?locale=en-GB), checked 2026-12-27). Razorpay was selected for the requested INR recurring test flow; availability of specific mandate methods still depends on the merchant account.

The existing two billing models were extended with explicitly approved typed fields and indexes. A command is durable before remote execution, and one unresolved checkout per user prevents competing mandates. Conditional leases serialize provider actions; provider calls are outside retryable MongoDB transactions. Receipts, payment deduplication and subscription state commit together. Unknown create acceptance is searched by its stored provider note and is not blindly retried. Unresolved operations require explicit reconciliation/review, trading automatic recovery speed for duplicate-charge prevention.

Checkout uses payment_id plus the stored subscription ID for its signature. A captured, unrefunded, full-price INR invoice must match the current provider interval before extending access. This intentionally excludes authorisation-only charges, taxes/add-ons/offers and proration. Provider status is distinct from the saved paid interval: failed renewals never extend access, and already-paid access survives cancellation/halt until expiry. Webhooks deduplicate globally by provider event ID and fetch current provider state rather than applying delivery order.

Supported plan changes are scheduled at cycle end. Domestic-card, UPI and other mandate capabilities cannot be assumed to support in-place changes; see [Razorpay update restrictions](https://razorpay.com/docs/payments/subscriptions/update/). Unsupported updates use confirmed cancellation before creating a replacement starting at paid expiry and requiring new Checkout authorization. No refund or immediate proration is promised. Mock plans retain their original immediate simulation behavior.

Website capacity reconciliation reuses current audit policy and the approved persistent Website model. It pauses excess records without deletion. Mock remains useful without provider credentials. Real Razorpay checkout/webhook delivery, merchant configuration and payment-method compatibility remain separate manual verification gates.

## Website and transport completion

The prior audit/AI/job modules were retained. Website CRUD, a safe native HTTP transport and frontend lifecycle pages were missing. Creation stores a private client key/payload digest on Website and returns a constant accepted receipt; archived records retain retry receipts. Website is the only new persistence model; no User or AuditRun field was added.

Safe requests validate every DNS answer and connect through a pinned lookup callback with a fresh nonpooled connection. Both compressed and decompressed bodies are capped at 2 MiB, protocols/default ports are restricted, redirects are exposed for revalidation, and application cookies/authorization are never forwarded. Registration checks robots rules within an eight-second budget. The crawler caps all requests at 32, page attempts at six, concurrency at two and duration at 120 seconds. Internal query variants and obvious action/admin paths are excluded. Domain ownership verification is not required; it remains a possible production control.

Scoring html-v2 preserves the four established categories and weights rather than invalidating historical score contracts. Technical findings remain in best practices and content findings in SEO. Added content/button/structured-data checks and sample-coverage findings use the existing typed check schema. Empty alt text is flagged for manual review rather than called a definite violation. Older html-v1 reports retain their saved version and scores. Different versions should be interpreted accordingly in the history trend.

Three key trade-offs are native pinned HTTP instead of browser rendering (bounded resources, no rendered metrics), owner serialization through an existing timestamp instead of a new lock model (simple atomic capacity with one extra owner write), and retaining existing score categories instead of changing response/model contracts (compatible history, explicit grouping of technical/content checks). Global owner scans, report aggregation and single-process crawl throughput remain likely first bottlenecks at 10,000 users; no load capacity is claimed.

## Parser and job failure isolation

A failure to save an ineligible job's terminal state previously ended the current worker loop and could leave unrelated jobs unprocessed. Each job dispatch now has its own error boundary; a regression with concurrency one verifies that the next queued audit still completes. Atomic leases and the shared concurrency budget are unchanged.

Cheerio's current dependency tree has published parser advisories and no compatible fixed release. A forced downgrade or incompatible domutils override would change HTML behavior. Network and body limits alone cannot interrupt synchronous CPU work, so parsing runs in a disposable Node worker. Each page receives at most five seconds, 64 MiB of V8 old generation, 16 MiB of young generation and a 4 MiB stack. The parent awaits termination before releasing that page slot. Abort signals terminate parsing during shutdown. This adds worker startup cost and can reject unusually complex pages; it preserves existing findings, scoring and report contracts. These are resource mitigations, not a claim that the upstream advisories are patched or that resident memory equals the V8 limits.

The earlier worker/parser review added no persistence fields or dependencies. The subsequent approved performance integration adds the optional typed AuditRun.performance fields and indexes described below; existing HTTP/HTML observations and historical scores are preserved.


## PageSpeed and real-user performance

Official PageSpeed v5 runs against the registered homepage for mobile and desktop after the HTML report commits. AuditRun.performance is an optional, approved typed subdocument with two additive indexes; no collection, raw Google JSON or backfill of historical audits is introduced. Existing report reads gain an optional performance property; no new endpoint is required. Google calls and inference remain outside database transactions and HTTP handlers.

The three main trade-offs are independent durable phases instead of repeating crawls on provider errors; a bounded per-process Google queue instead of new distributed infrastructure; and explicit unavailable/partial measurements instead of fabricated values or changing historical health scores. These keep the integration maintainable while preserving honest provider and hosting limitations.

FlowPilot health remains html-v2: SEO 35%, HTTP/HTML performance 30%, accessibility 20%, best practices 15%. Technical checks remain in best practices and content checks in SEO. Lighthouse categories are separate 0-100 values, with no duplicated health penalties. A missing Google value is omitted, never converted to zero or a passing check. Existing HTML scoring still applies when Google is disabled or unavailable; there is no composite Google/HTML score.

LCP, FCP, Speed Index, TBT and available server-response TTFB retain milliseconds; CLS is unitless. TBT is a lab metric and never substitutes for INP. CrUX provides real-user p75 LCP/INP/CLS for the stated device and page/origin scope. PSI CLS field percentiles are divided by 100; direct CrUX decimals are retained. Good thresholds are LCP <=2500 ms, INP <=200 ms and CLS <=0.1; needs-improvement upper bounds are 4000 ms, 500 ms and 0.25. Assessment needs LCP and CLS; under Google's documented rule, missing INP does not prevent assessment when those two exist. If either is absent, assessment is insufficient. Collection dates are saved only when supplied. PSI field data is used first; optional direct CrUX fills unavailable/partial scopes because Google plans to remove PSI field data.

Performance work shares existing JOB_CONCURRENCY and current Business priority. Atomic claim and unexpired-token predicates fence old workers; the lease is twice the configured PageSpeed timeout plus 60 seconds, covering two device requests and bounded CrUX calls. Mobile/desktop results are saved independently. Three attempts maximum use 30-second exponential backoff and Retry-After up to 24 hours. Retries reuse the same AuditRun and retry failed devices/scopes. Provider acceptance followed by a crash may repeat an external request, but cannot create a second report. Disabled/deleted/paused accounts or websites, capacity restrictions and changed URLs are rechecked before calls and writes.

A one-hour cache is scoped to the same owner, website and exact requested URL. Reuse preserves original measurement/fetch timestamps and source AuditRun; a new wrapper never renews freshness. Complete and partial records preserve available data. Missing CrUX traffic is not retryable and is shown as insufficient data. A provider failure never changes the basic COMPLETED audit. AI waits for terminal performance state and consumes only bounded, sanitized structured measurements and grounded findings; existing completed AI results are not regenerated.

One in-process Google request runs at a time with at least one second between starts; 429 applies a service-specific cooldown of at least 30 seconds. There is no claim of a guaranteed free quota. At 10,000 users, slow external analysis and aggregate Google quota are likely to bottleneck before indexed report reads. Multiple processes share MongoDB claims but multiply outbound concurrency; use a centralized quota policy before scaling replicas. Persistent worker hosting remains necessary; sleeping and serverless HTTP deployments cannot ensure continuous execution.

References: [PageSpeed v5 contract](https://developers.google.com/speed/docs/insights/rest/v5/pagespeedapi/runpagespeed), [PSI assessment rules](https://developers.google.com/speed/docs/insights/v5/about), [CrUX API](https://developer.chrome.com/docs/crux/api).


## Severity and historical comparisons

Existing HIGH/MEDIUM/LOW issue severity and grounded AI priority are retained; no schema or API change was needed. Report presentation sorts saved issues by severity without mutating them. PageSpeed diagnostics are medium priority, while observed poor CrUX metrics map to high and needs-improvement to medium. This is a review priority, not a claim of a security vulnerability.

The existing overall trend previously joined every completed score on a history page, including different scoring versions. Comparison now loads at most the page's 20 completed reports through existing owner-protected detail reads, only when expanded. It reuses React Query caches and the existing SVG chart; no chart library or duplicate endpoint. Health compares the same URL and scoring version; Lighthouse compares the same registered URL, strategy and exact Lighthouse version. Field comparisons require the same source, page/origin URL and scope, metric, p75 and units. Measurement/fetch times and available collection windows remain visible; overlapping rolling CrUX windows are disclosed. Reused observations are labelled instead of presented as new improvement. Failed/missing data and one-report histories produce no fabricated trend.


## Explicit DNS configuration

DNS_SERVERS optionally selects comma-separated DNS IP addresses before MongoDB initialization. The default leaves system DNS unchanged. The local Atlas SRV resolver refused queries while explicit public resolvers succeeded, so the local ignored .env opts in; application code has no hardcoded fallback. This applies to Node DNS resolution in that backend process, including MongoDB SRV/TXT lookups, not operating-system DNS. Managed deployments should leave it empty or select their approved resolvers. Existing credentials and database records are preserved.


## Local and production configuration

Each app maintains a private .env for local use and .env.production for production. The sanitized backend/.env.example documents accepted defaults; production credentials remain private. Backend npm start preloads the optional production file, and NODE_ENV=production selects it without falling back to local secrets. Hosting environment values take precedence. Vite uses its standard production-mode overrides. Existing database and provider credentials are retained; this split does not isolate database contents. Production URLs must be supplied before deployment, with secure cross-site cookies for unrelated frontend/backend origins.


## Database initialization for direct HTTP exports

Vercel can import src/app.js without running server.js, which left the original export disconnected from MongoDB and caused buffered login queries to fail after ten seconds. The persistent server and exported app now share one database/index initializer. It memoizes concurrent startup, reuses a global MongoDB connection/promise cache, reconnects when needed, clears failed promises for a later request and exposes sanitized 503 errors. Production index creation is an explicit administrative prerequisite rather than a cold-request operation. Liveness bypasses initialization. Automated tests remain opt-in for request initialization and use isolated databases. The direct HTTP export never starts background timers; continuous audits, performance and AI work retain the persistent process requirement.


## Proxy trust for hosted Express

The input-format fix in commit 4d96e34 accepted 1/true but retained false for missing, empty and explicit false/0 settings, including production. Tracing found one Express factory and one trust setter before the API limiter, shared by the direct src/app.js export and server.js; no duplicate backend or alternate API entry bypasses it. Hosted environment values cannot be read from this checkout, so the exact deployed input is unconfirmed. The old false default remained a reproducible source of the reported behavior.

Missing/empty TRUST_PROXY now selects one hop in production and false locally. The Vercel system marker VERCEL=1 enforces numeric one-hop trust even with an obsolete false/0 override. Outside Vercel, explicit false/0 and reviewed IP/CIDR allowlists remain supported. Invalid inputs fail startup. Effective trustProxy and its source are logged before requests; Boolean true is never passed to Express.

Express resolves X-Forwarded-For with bounded trust and does not parse RFC Forwarded. Both limiter factories explicitly disable only the forwardedHeader diagnostic because that header is intentionally ignored, including when req.ip equals the socket address. All other default validations, IPv6 grouping, account quotas and request limits remain enabled. Existing public health, root 404 and authentication response envelopes are preserved.

The global MongoDB cache shares established connections and pending promises across warm invocations/module reuse, registers connection listeners once and clears failed attempts. It cannot share a connection across separate cold processes. DB_ENSURE_INDEXES defaults off in production, disables Mongoose autoCreate/autoIndex and skips authentication, billing, audit and scheduler index checks in startup. The additive db:indexes command must run against the reviewed target before first traffic or after index changes; existing unique/TTL indexes are preserved. Explicit startup opt-in remains available. Liveness never initializes MongoDB, and startup logs record initialization duration without credentials. Network, region and provider latency still affect cold starts; no specific hosted latency is guaranteed.


## Public website compatibility

Website registration accepts public HTTP/HTTPS domains without a per-domain allowlist. The local DNS64 resolver can return well-known NAT64 addresses alongside public IPv4 records. For 64:ff9b::/96, network validation checks the embedded IPv4 against the same public-unicast rules and pins the original IPv6 address and family. Private, metadata, reserved and local-use translation prefixes remain blocked, including mixed public/private DNS answers. See [RFC 6052](https://www.rfc-editor.org/rfc/rfc6052.html#section-3.1).

Some public SPA deployments serve their index HTML with status 200 at /robots.txt. Registration and crawling now parse applicable rules instead of rejecting the entire response because it contains HTML. Valid Disallow rules still apply; an HTML fallback is reported as a missing valid robots file. HTTP denial and server/network failures remain conservative. This follows the parsing-error and unmatched-group behavior in [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html#section-2.3.1.5).
