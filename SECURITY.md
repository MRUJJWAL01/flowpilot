# Security

This document records implemented controls and outstanding requirements. The current implementation is not a claim of complete production readiness.

## Implemented API controls

- Helmet headers, disabled X-Powered-By, bounded JSON/URL-encoded bodies and a parameter limit.
- Exact credentialed CORS allowlists and approved request headers; no wildcard origins.
- Server-owned correlation IDs and structured sanitized error responses.
- Proxy trust disabled by default; configured proxies must use explicit IPs/CIDRs.
- General API limits plus authentication-specific IP/account/user controls.
- No-store responses for authentication, profiles, administrator and billing routes, including errors.
- Strict allowlisted request schemas, normalized email and explicit public user serialization.
- No authentication secrets, password/reset hashes or refresh-token hashes in public user responses.

## Passwords and authentication

bcrypt uses asynchronous operations and a configurable work factor, default 12 and minimum 10 outside tests. New passwords require at least 10 characters, preserve spaces/case and must fit within 72 UTF-8 bytes. Password hashes are excluded from default queries/serialization; login retrieves them explicitly.

Access/refresh JWTs use separate secrets and audiences, explicit HS256 verification, issuer/purpose/expiry checks and random token identifiers. At least 32 UTF-8 bytes are required for each distinct signing secret outside tests. No production secret defaults or hardcoded account credentials exist.

Refresh tokens are only sent through HttpOnly host-only cookies. Persistence contains their SHA-256 hashes, session ownership, version, counter, expiry and revocation state. No plaintext refresh token is stored.

Every protected request checks current account status/authVersion and live session state, and loads roles from the database. Cookie refresh checks these independently. Regular users cannot access administrative endpoints or assign role/status/authVersion through request bodies.

Registration and login endpoints are enabled. Registration duplicates are rejected by the normalized email unique index. Neither operation is automatically retried or uses a request ledger. A lost registration response may require login, and an explicit login retry creates another independent session. See DECISIONS.md for the retry limitations. Frontend forms prevent repeated submission while pending and preserve appropriate input after failures.

## Session rotation and revocation

Refresh rotation is a MongoDB compare-and-set operation including session/user identity, expected current hash, rotation counter, authVersion, active revocation state and expiry. Absolute expiry does not slide.

A stale valid signed token revokes its family and clears the cookie through the error path. Arbitrary malformed/forged tokens do not revoke unrelated sessions. Concurrent refreshes can trigger strict replay revocation; clients must use single-flight refresh and coordinate tabs.

Current logout is idempotent and clears cookies even when a token is invalid/missing/expired. Logout-all, password reset/change and account disabling increment authVersion. Older session cleanup only targets versions below the new version; failures are logged while version invalidation remains effective.

Reactivation requires a fresh login and never restores old sessions. Administrators cannot change another ADMIN account's status or manage their own status through the user-management endpoint.

## Cookies and CSRF

The refresh cookie is HttpOnly, host-only, Path=/api/v1/auth and SameSite=Lax by default. Production requires Secure cookies and HTTPS frontend origins. SameSite=None requires HTTPS and Secure; it is an explicit deployment choice. Cookie clearing uses matching scope/options.

Every account mutation requires X-FlowPilot-CSRF: 1. Browser Origin must match trusted configuration; browser fetch metadata without Origin is rejected. JSON is required for body-bearing mutations. The application-specific header, origin and content-type checks are complementary; CORS or SameSite alone are not considered sufficient.

Prefer same-origin /api proxying. Third-party cookie policy may still prevent cross-site authentication. Actual production cookie/CSRF/proxy behavior requires deployment-specific verification.

## Recovery and email

Reset credentials use 32 random bytes, hashed storage and a 15-minute default expiry. Links use trusted FRONTEND_URL and fragments instead of normal request queries. Forgot-password returns the same generic response for unknown/disabled/present accounts and provider failures.

Reset consumption is atomic and single-use. It checks expected hash/expiry/account/version while replacing the password, clearing the credential and incrementing authVersion. Password change checks the current password and rejects unchanged/stale concurrent changes. Both require fresh login afterward.

The console email provider does not deliver mail. Link output is off by default, requires ALLOW_CONSOLE_RESET_LINKS=true for deliberate development, is separate from normal structured logs and is forbidden in production. Console links are still credentials: protect terminal access and never copy them into public issues/log archives. A real production delivery provider remains unimplemented.

## Logging and secrets

Request logging allowlists method/path/status/duration/correlation ID and strips query strings. It excludes bodies, cookies and authorization/API-key headers. Structured redaction covers password hashes, reset/session hashes, current/new passwords, token fields, signing secrets and admin configuration. Provider/driver errors are classified without raw credential-bearing messages.

.env and environment-specific secret files are ignored; .env.example contains no real values. Never commit JWT keys, database credentials, tokens, logs or dumps. All VITE_ variables are public browser configuration. Use protected server environment/secret management, least-privilege database accounts and restricted network access. Rotate exposed credentials.

## Tests and operational limits

Tests use real isolated loopback MongoDB databases with flowpilot_test_ names, or a temporary MongoDB process. Tests never use the application's normal MONGODB_URI. Only known model documents inside the verified test database are cleaned. The production application connection function remains disabled in NODE_ENV=test; test helpers own their isolated connections.

Database uniqueness, TTL indexes, refresh/reset races, live authorization, role checks, admin operations and real CLI/startup are verified by tests. Session TTL cleanup is not an authorization control; expiry is enforced by application queries. Authentication uses single-document transitions; billing subscription/event writes require replica-set transactions.

Rate-limit stores currently live in process memory and are not shared across replicas. Production recovery mail, configured-host/Atlas deployment, multi-instance rate limiting and healthy signal-draining behavior on Windows remain unverified or incomplete. See docs/VERIFICATION.md for exact results.

The pre-existing backend dependency audit reported 11 findings (3 moderate, 8 high), including the unused Cheerio/parser tree. No forced upgrades were applied. Recheck applicable advisories before crawling or deployment. The existing bcrypt native module now passes actual hashing/verification and CLI tests.

## Required for future features

Website crawling must block private/reserved/metadata IPv4/IPv6 targets, validate DNS and every redirect, prevent rebinding, enforce response/decompression/time/page/concurrency limits, respect robots.txt and avoid forwarding credentials across origins. The audit crawler now enforces document scope, robots policy and request budgets through an injected safe HTTP adapter. The existing SSRF-safe transport has not yet been supplied or verified; external execution remains pending that integration.

Real payment integration still requires provider-authenticated raw-body webhooks, provider reconciliation and appropriate operational controls. Core billing uses authenticated local mock completion; no public webhook receiver or real payment processing is enabled.

AI must treat crawled content as untrusted, isolate instructions from website data, validate provider outputs and prevent prompt injection from exposing credentials or invoking privileged operations. No AI integration exists.

Persistent jobs need leases, bounded work, priority, retries/backoff, recovery and idempotency. No jobs run; storage cannot make a sleeping/stopped backend execute work.

Website-domain ownership and atomic subscription-limit enforcement must accompany website creation. Core billing ownership and entitlement policy are implemented; website reconciliation is not.

## Browser authentication controls

Access credentials exist only in module memory. They are never written to localStorage, sessionStorage, IndexedDB, URLs or persistent query caches, and are never broadcast. Refresh credentials remain in browser-managed HttpOnly cookies and are not read by JavaScript.

Restoration shares one initialization job through StrictMode, refreshes under coordination and loads /auth/me before protected rendering. Network failures produce a recoverable ERROR state. A stable HTTP 401 ACCESS_TOKEN_EXPIRED may renew once; ordinary forbidden, invalid, revoked and disabled responses do not cause refresh loops. Mutation replay requires explicit opt-in and a confirmed pre-operation authentication rejection, never an ambiguous transport failure.

Browser requests send the CSRF header automatically on mutations and let the browser provide Origin. Transport rejects absolute/protocol-relative request targets and unauthorized base-URL overrides before dispatch. Backend CORS/CSRF checks remain enabled. Safe redirect handling accepts only implemented internal destinations and rejects external, protocol-relative, malformed and unsafe paths.

Web Locks serialize cookie operations across supported tabs. Lock acquisition has a bounded wait and a recoverable error; denial before acquisition uses the local queue without retrying work already started. BroadcastChannel messages contain only event type and an ephemeral sender ID. Login triggers independent verification, profile events trigger a new current-user request, and sign-out clears local state across connected tabs. Event handlers are removed on cleanup. Unsupported browser features retain the per-tab queue but cannot guarantee cross-tab coordination or immediate notifications.

Sign-out advances a session generation immediately, clears memory/private query data and rejects late responses from the old session. Server revocation failures are shown explicitly with a retry action. The application does not claim an HttpOnly cookie was removed without a confirmed response; reloading after failed sign-out can restore a valid server cookie.

Recovery fragments are captured in memory and removed from history. StrictMode and new links opened in the same tab are supported; a reload after removal requires a new/opened link. Password reset/change clears authentication and requires fresh login. Forms do not persist password values, omit confirmation from payloads, preserve failed input and prevent duplicate pending submissions.

Frontend logs allow only event labels, status, code and request ID metadata. UI rendering uses React text escaping; no raw server HTML or decoded JWT authorization is used. Native dialogs include an explicit Tab focus loop, cancel behavior and focus restoration.

Actual Chrome integration and responsive checks are recorded in docs/VERIFICATION.md. Other browser engines, unsupported-feature behavior in production, HTTPS/proxy hosting and third-party cookie policy still require environment-specific verification.

## Core billing boundaries

Every billing read and command checks the existing live bearer/session authorization. Commands additionally require CSRF/origin verification, JSON, strict allowlisted fields and a client-generated Idempotency-Key. Ownership is derived from authentication, never from a supplied userId. Another user's checkout returns 404.

Plans, prices, outcomes and entitlements are resolved by trusted server code. The only client-selectable outcomes belong to the explicitly labelled mock simulator and never represent real payments. External mock events are rejected. Stripe secrets are neither sent to the browser nor consumed by this mock provider.

A unique subscription userId index prevents conflicting records. A unique provider/providerEventId index binds request keys to user/command and typed payload hashes. State changes, checkout outcome consumption and durable response receipts share a transaction; subscription revisions reject stale successful completions. Receipts store no arbitrary event JSON, card numbers, CVV or credentials. Sensitive responses disable caching, and logs omit bodies, headers and signing/payment secrets.

Billing writes fail safely with 503 on standalone MongoDB. Query-client mutation retries are disabled; an explicit retry uses the existing in-memory command key. Successful receipt replay does not reapply a later-superseded subscription change. Paid mock access expires without renewal; expired/non-active paid state receives Free entitlements. Real gateway verification, recurring billing, receipt retention/archival and future website/scheduler reconciliation remain outside the core implementation.

## Audit controls and pending integration

Audit read routes require live authentication and server-loaded website ownership, validate IDs/pagination and suppress caching. Reports are additionally filtered by userId, websiteId and auditId. Missing website integration fails with an explicit 503 rather than accepting client ownership claims. Execution checks active users and websites, uses atomic claims and fences finalization with a private token; that token is redacted and excluded from public serialization.

Crawled HTML is untrusted. Parsing never executes scripts or fetches assets, report text is bounded, and frontend output uses React text escaping. Raw HTML and JSON-LD payloads are not persisted. Requests must use the supplied SSRF-safe HTTP utility with public-address validation, DNS pinning, redirect revalidation, TLS checks and encoded/decoded size caps. No direct fetch or alternative HTTP client is used as a fallback.

The actual network utility is not present, so transport SSRF safety and live external audits have not been established. Fixture transport tests validate crawler decisions without making external requests. The report UI component is tested independently; Website Details integration and actual website ownership storage are pending the supplied implementation. No background scheduler, PageSpeed call, JavaScript rendering or accessibility certification is claimed.

## Background audit execution

The manual audit endpoint requires live authentication, owner validation, CSRF verification, strict empty-body validation and a bounded Idempotency-Key. The server enforces subscription frequency and capacity independently of frontend controls. A database unique partial index prevents overlapping queued/running jobs per website. Replica-set transactions persist a queue record before advancing its schedule.

Worker concurrency, total attempts, exponential retry delay and a 150-second execution lease are bounded. Only the active execution token can finalize a report; tokens are never returned to browsers. Disabled accounts and paused/deleted websites are rejected at dispatch and final persistence. No network crawl occurs in HTTP handlers or database transactions. Completion integrations cannot invalidate a saved report.

The existing safe HTTP implementation remains mandatory and has not been supplied or verified. No unrestricted network fallback is provided. A credential-like value was removed from .env.example; rotate it with its provider if it was valid. Local .env files were not read or modified.

## AI data and administrative controls

AI credentials remain backend-only and are never part of report data or frontend VITE_ variables. Sanitized score/finding inputs exclude raw HTML, account fields and query credentials. Obvious email/token patterns and sensitive path segments are redacted; this is data minimization, not a guarantee that all personal information can be identified. Provider routing denies data collection and caps model token prices at zero; account/provider privacy eligibility can still prevent inference.

Website-derived strings are untrusted. System instructions separate data from instructions, output is validated against saved findings, model tool calls are rejected and React renders text without injected HTML. Prompt injection cannot be eliminated by wording alone; no tools, command execution or website mutation are granted.

AI endpoints require live user/session state, website/audit ownership, a completed audit and current paid entitlement. Atomic leases, bounded attempts, retry backoff and private idempotency keys protect writes. Saved AI data remains inaccessible to Free users through both AI endpoints and dashboard counts. An AI failure never changes a completed audit.

Admin endpoints enforce the ADMIN role on the server. Account data uses explicit projections; hashes, reset state, refresh credentials and provider secrets are excluded. Disabling a regular account increments authVersion and revokes sessions. Re-enabling requires a new login. Administrative accounts cannot be modified through the status endpoint.

Production blockers remain: the supplied SSRF-safe website transport and lifecycle are absent, console email cannot deliver recovery links, deployed-origin cookie behavior is unverified and no deployment has been performed. See DELIVERY.md and DEPLOYMENT.md.
