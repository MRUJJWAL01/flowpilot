# Architecture decisions

Last reviewed: 2026-12-26.

## Independent JavaScript applications

React/Vite provides a focused single-page frontend; Express owns the API. Separate package manifests, lockfiles and environment files allow independent development and dependency lifecycles within one repository. There is no root npm workspace, TypeScript migration or server-rendering framework.

Controllers remain thin. Services own business rules, models own persistence/indexes and providers isolate external transports. app.js is importable without database/network startup; server.js owns infrastructure and process lifecycle.

## MongoDB and authentication persistence

User and RefreshSession are explicit Mongoose models with typed fields, timestamps, email uniqueness and session expiry/revocation indexes. No arbitrary JSON/Mixed columns are used. Billing uses the separately approved Subscription and BillingEvent models; authentication remains limited to User and RefreshSession.

Required authentication indexes are created additively before the HTTP listener opens. Startup fails if they cannot be created. No existing index is dropped through syncIndexes.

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

Agenda/MongoDB persistence remains planned, reusing the existing datastore without adding Redis solely for background work. No recurring-payment jobs, real charges, external website audits or AI calls run. Plan constants remain immutable backend policy; mock pricing is configured separately in integer paisa.

Real email delivery, business modules, deployment/CI and broader production infrastructure verification remain outstanding. A stopped/sleeping backend cannot perform continuous scheduled work.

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

Local mock checkout satisfies the development flow without external credentials or real payments. The UI labels mock pricing, simulation controls and absence of automatic renewal. Reserved Stripe settings are not consumed; a production provider and verified raw-body webhook implementation remain separate work.

Subscription has one unique userId record and a revision. BillingEvent doubles as an event/command receipt ledger, avoiding a third persistence model. Its provider/event identifier uniquely scopes each client-generated key to user and command. All monetary values are integer paisa, currency INR; fields are typed and contain no card data or arbitrary JSON. No authentication columns changed.

Subscription changes, checkout consumption and typed response receipts commit in one MongoDB transaction. Replica-set support is therefore required for billing writes and was explicitly approved. Authentication/Free reads still work on standalone MongoDB. The driver may retry transient transactions, but callbacks have no external side effects. Browser/network mutations are not automatically retried; explicit retries retain their command key while the page remains open. Reload loses the in-memory key, so checkout completion is also deduplicated by checkout ownership/identity and outcome.

Matching command retries replay the original response, including after later plan changes; the current-subscription read is authoritative for current access. A conflicting key/payload or a changed terminal checkout outcome returns 409. A checkout captures the subscription revision, so stale completions cannot overwrite newer changes. Transactions roll back both the state update and receipt on failure. Receipts are not TTL-deleted; retention/archival needs an explicit future policy.

Successful mock checkout starts one calendar month of access, without automatic renewal, proration or a real charge. Upgrade/downgrade and cancellation take effect immediately; failed/cancelled checkout preserves prior access. Missing, expired, pending or past-due paid state resolves to Free. No browser redirect can activate a plan. External mock events are rejected, and no public webhook receiver is mounted.

Entitlement helpers reuse PLANS for website capacity, audit intervals, AI and priority. Future website creation must combine capacity enforcement and insertion atomically. Downgrades must preserve records/history, retain the oldest allowed active websites, pause excess records with SUBSCRIPTION_LIMIT, raise incompatible intervals and apply updated AI/queue policy to future jobs. These domain modules are absent, so reconciliation remains an integration contract rather than a running worker.

## Website audit engine

Cheerio reuses the existing HTML parser dependency without a browser engine, script execution or asset loading. Separate modules own extraction, SEO, accessibility, HTTP/HTML performance checks, scoring, crawling, report assembly and persistence. The crawler uses only an injected SSRF-safe single-hop transport; there is no unrestricted network fallback.

At most six HTML page attempts are made, with at most two concurrent page requests, five redirects per resource, bounded body sizes and a 120-second run budget. Crawl links stay within the resolved homepage origin. robots.txt is checked before fetching page/redirect targets; restricted or unreadable policies fail conservatively. Crawl-delay is observed, obvious action/session links and nofollow links are excluded, and individual internal-page failures remain visible without discarding a successful homepage audit.

Scoring version html-v1 uses equal-weight measured checks within each category, then SEO 35%, performance 30%, accessibility 20% and best practices 15%. Unmeasured checks are excluded from the category denominator and reported separately; a category with none scores zero. Overall scores are rounded and clamped. Title/description lengths, HTML size, response time, redirect chains and heading recommendations are documented heuristics. Metrics do not establish search rankings, Core Web Vitals or WCAG compliance. PageSpeed is not integrated and requires no key.

AuditRun uses approved typed fields/subdocuments and stores no raw HTML or JSON/Mixed blob. User-scoped unique run keys make retries durable. Atomic claims use private execution tokens and expiring leases, with bounded retry counts. Stale executors cannot overwrite a newer claim. Final report and Website.lastAuditAt persistence use one short transaction outside crawling.

The provided website integration remains a prerequisite. The actual Website model and safe transport are absent; no replacement is introduced. Report reads fail explicitly with 503 until the existing model is loaded. The frontend report panel is implemented but is not mounted into a nonexistent Website Details page. Two-site external verification, actual transport SSRF validation and Website.lastAuditAt transaction integration remain unverified. Background scheduling and manual queueing are implemented behind the same missing integration boundary; see the scheduling decision below.

## Persistent audit scheduling

One UTC node-cron task discovers due websites every minute. AuditRun stores the durable queue; no Redis, new entity or field is needed. A unique partial websiteId index prevents simultaneous QUEUED/RUNNING rows. Scheduled keys identify the website and logical due timestamp. Manual requests use an owner-scoped client key and replay the original 202 receipt; conflicting reuse returns 409. Queue insertion and conditional schedule advancement share a short MongoDB transaction.

Workers claim with an atomic token/lease update and finalize only while the token and lease remain valid. Expired executions can be reclaimed, and exhausted executions become terminal. Classified transient failures return to QUEUED with exponential backoff, derived from completedAt and attemptCount. Permanent and unexpected failures do not automatically retry. JOB_MAX_ATTEMPTS counts total attempts, including crash recovery.

Current account, ownership, website status, subscription capacity and audit interval are checked before dispatch and again before saving a report. Business jobs receive priority from current subscription records. Retry checks exclude the same run; new manual runs cannot bypass plan frequency. Oldest active websites retain capacity after a downgrade. Lifecycle reconciliation is provided as a helper; the missing website module must call it on creation/resume/schedule changes.

The process must stay alive. Concurrency is per process; multiple instances share MongoDB claims but increase total execution concurrency. Candidate discovery is bounded to 100 per pass; larger installations need cursor-based fair discovery and a dedicated worker deployment. The actual Website schema, its due index, safe HTTP transport and Details page are still absent and are not recreated. No live audit or dashboard end-to-end result is claimed.

## AI analysis and account dashboards

OpenRouter uses a configurable free model and the existing Axios client. Only sanitized structured findings, measured numeric metrics and scores are sent. Strict JSON output and local Zod validation bind every recommendation to a saved finding/page; source evidence, problem and priority override generated equivalents. This limits unsupported claims but cannot prove every generated suggestion correct. No model tools or website modifications are enabled.

The approved typed AuditRun.ai subdocument separates AI state from the completed audit. Atomic token/lease claims, bounded retries and durable owner-scoped retry keys prevent duplicate saved results. Provider timeouts may still represent accepted upstream inference, so exactly-once external requests are not claimed. Free downgrades preserve historical results while backend reads/generation enforce the current entitlement.

The shared worker bounds combined audit/AI concurrency and retains current Business priority. Completed paid reports missing AI state can be recovered in bounded polling. Missing credentials produce a configuration error without preventing application startup.

Dashboards aggregate real owner-scoped audits, latest completed website scores and current plan limits. Missing website counts/schedules are null rather than fabricated zero values. Admin plan filtering uses effective subscription state and explicitly projected public account fields. Existing policy disallows changing administrative accounts, protecting self-access and the last administrator. No unrestricted role editor is introduced.

At 10,000 users, bounded single-process crawl concurrency and repeated due/AI discovery are likely bottlenecks before any scaling guarantee can be made. Large report aggregations and global subscription-priority scans also need measurement, indexed cursors and fair queue selection. A dedicated worker deployment, bounded report retention and shared request quotas would require load evidence and business decisions. Render Free sleep prevents continuous execution; the prepared configuration is for demonstrations, not a 24/7 production guarantee.
