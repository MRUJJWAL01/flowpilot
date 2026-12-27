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

.env and .env.production contain private configuration and are ignored. The sanitized backend/.env.example documents defaults without credentials. Backend production configuration does not fall back to local .env values. Never commit JWT keys, database credentials, tokens, logs or dumps. All VITE_ variables are public browser configuration. Use protected server environment/secret management, least-privilege database accounts and restricted network access. Rotate exposed credentials.

## Tests and operational limits

Tests use real isolated loopback MongoDB databases with flowpilot_test_ names, or a temporary MongoDB process. Tests never use the application's normal MONGODB_URI. Only known model documents inside the verified test database are cleaned. The production application connection function remains disabled in NODE_ENV=test; test helpers own their isolated connections.

Database uniqueness, TTL indexes, refresh/reset races, live authorization, role checks, admin operations and real CLI/startup are verified by tests. Session TTL cleanup is not an authorization control; expiry is enforced by application queries. Authentication uses single-document transitions; billing subscription/event writes require replica-set transactions.

Rate-limit stores currently live in process memory and are not shared across replicas. Production recovery mail, configured-host/Atlas deployment, multi-instance rate limiting and healthy signal-draining behavior on Windows remain unverified or incomplete. See docs/VERIFICATION.md for exact results.

The current production-only backend dependency audit reports 9 findings (8 high, 1 moderate) in the active Cheerio/parser tree. No compatible fixed Cheerio release is available; forcing the suggested old major or incompatible transitive versions was not applied. Untrusted parsing now runs outside the API event loop with explicit termination and V8 resource limits. This reduces availability exposure but does not clear the upstream advisories; review patched releases before production. bcrypt hashing/verification and CLI tests pass.

## Website, billing and background controls

Website HTTP requests validate canonical URLs and all DNS answers, reject private/reserved/loopback/link-local/metadata IPv4 and IPv6 (including mapped addresses), pin a validated address to each connection and revalidate every redirect. Default ports only, verified TLS, no pooled DNS reuse, encoded/decoded size caps, overall deadlines and a global eight-request concurrency bound limit resources. Robots restrictions are checked before page requests. No arbitrary client headers, application tokens or cookies are sent.

Mock billing uses authenticated local completion. Razorpay Test Mode adds a signed raw-body webhook and provider reconciliation; live credentials are rejected. Real merchant checkout/delivery and operational configuration remain unverified.

AI must treat crawled content as untrusted, isolate instructions from website data, validate provider outputs and prevent prompt injection from exposing credentials or invoking privileged operations. The backend OpenRouter integration validates structured recommendations, grounds references in saved findings and renders output as text; these controls limit exposure but do not prove every recommendation correct.

Persistent jobs use leases, bounded work, Business priority, retries/backoff, crash recovery and idempotency. A failed job cannot stop the remaining jobs in the poll. Storage cannot make a sleeping/stopped backend execute work.

Website creation/resume enforces atomic per-owner subscription limits. Downgrades pause excess active sites without deleting records or history. Domain ownership verification is outside the current scope; registration validates public accessibility and safe network targets.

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

Plans, prices, outcomes and entitlements are resolved by trusted server code. The only client-selectable outcomes belong to the explicitly labelled mock simulator and never represent real payments. External mock events are rejected. Mock billing does not consume payment credentials. Razorpay exposes only its public test Key ID and owned subscription identifier to Checkout.

A unique subscription userId index prevents conflicting records. A unique provider/providerEventId index binds request keys to user/command and typed payload hashes. State changes, checkout outcome consumption and durable response receipts share a transaction; subscription revisions reject stale successful completions. Receipts store no arbitrary event JSON, card numbers, CVV or credentials. Sensitive responses disable caching, and logs omit bodies, headers and signing/payment secrets.

Billing writes fail safely with 503 on standalone MongoDB. Query-client mutation retries are disabled; an explicit retry uses the existing in-memory command key. Successful receipt replay does not reapply a later-superseded subscription change. Paid mock access expires without renewal; expired/non-active paid state receives Free entitlements. Actual gateway delivery remains merchant-specific manual verification. Recurring Test Mode state synchronization and website/scheduler reconciliation are implemented; receipt retention/archival remains a future operational policy.

## Audit controls

Audit read routes require live authentication and server-loaded website ownership, validate IDs/pagination and suppress caching. Reports are additionally filtered by userId, websiteId and auditId. Missing website integration fails with an explicit 503 rather than accepting client ownership claims. Execution checks active users and websites, uses atomic claims and fences finalization with a private token; that token is redacted and excluded from public serialization.

Crawled HTML is untrusted. Cheerio does not execute scripts or fetch referenced assets. Reports and frontend text remain bounded/escaped; raw HTML is not persisted. The built-in transport is centralized across registration, pages, redirects, robots and sitemap requests. Safe URL validation is not domain ownership verification or proof that a target can never change its content.

The built-in network utility, Website ownership storage, Website Details and scheduler are integrated. Controlled transport tests and actual public-site audits are recorded separately in docs/FINAL_VERIFICATION.md. Google performance calls are now isolated as described below. FlowPilot itself does not execute website JavaScript or claim accessibility certification.

## Background audit execution

The manual audit endpoint requires live authentication, owner validation, CSRF verification, strict empty-body validation and a bounded Idempotency-Key. The server enforces subscription frequency and capacity independently of frontend controls. A database unique partial index prevents overlapping queued/running jobs per website. Replica-set transactions persist a queue record before advancing its schedule.

Worker concurrency, total attempts, exponential retry delay and a 150-second execution lease are bounded. Only the active execution token can finalize a report; tokens are never returned to browsers. Disabled accounts and paused/deleted websites are rejected at dispatch and final persistence. No network crawl occurs in HTTP handlers or database transactions. Completion integrations cannot invalidate a saved report.

All crawler requests use the implemented safe HTTP adapter; no unrestricted fallback is provided. Existing credentials are preserved and never printed. Rotate any credential previously exposed outside private configuration.

## AI data and administrative controls

AI credentials remain backend-only and are never part of report data or frontend VITE_ variables. Sanitized score/finding inputs exclude raw HTML, account fields and query credentials. Obvious email/token patterns and sensitive path segments are redacted; this is data minimization, not a guarantee that all personal information can be identified. Provider routing denies data collection and caps model token prices at zero; account/provider privacy eligibility can still prevent inference.

Website-derived strings are untrusted. System instructions separate data from instructions, output is validated against saved findings, model tool calls are rejected and React renders text without injected HTML. Prompt injection cannot be eliminated by wording alone; no tools, command execution or website mutation are granted.

AI endpoints require live user/session state, website/audit ownership, a completed audit and current paid entitlement. Atomic leases, bounded attempts, retry backoff and private idempotency keys protect writes. Saved AI data remains inaccessible to Free users through both AI endpoints and dashboard counts. An AI failure never changes a completed audit.

Admin endpoints enforce the ADMIN role on the server. Account data uses explicit projections; hashes, reset state, refresh credentials and provider secrets are excluded. Disabling a regular account increments authVersion and revokes sessions. Re-enabling requires a new login. Administrative accounts cannot be modified through the status endpoint.

Production gates remain: console email cannot deliver recovery links, live AI availability and actual Razorpay merchant setup require verification, deployed-origin cookie behavior is unverified and no deployment has been performed. The built-in website transport and lifecycle are implemented and tested. See DELIVERY.md and DEPLOYMENT.md.

## Razorpay Test Mode controls

Razorpay credentials are validated only in Razorpay mode; live key IDs are rejected. The Key Secret and independent Webhook Secret remain server-side and are redacted. No card information or raw webhook payload/signature is stored. The fixed official Checkout script is loaded only for a Razorpay checkout; a FlowPilot native dialog is not placed over it.

Protected billing routes use live account authentication, ownership, strict body/query validation, CSRF and client request keys. Mock outcome simulation is unavailable in Razorpay mode. Mode switching cannot silently replace a pending/active remote mandate. Signature comparison uses constant time; subscription Checkout signs payment_id|the server-stored subscription ID, while webhooks sign the original bounded raw bytes before JSON parsing.

Provider invoices/payments are fetched and checked for subscription association, current billing interval, exact trusted price, INR, captured status and absence of refunds. Authorization-only and failed charges do not grant paid access. Duplicate command/payment/webhook constraints, conditional leases and transactionally saved receipts protect retries and stale writers. Out-of-order events cannot overwrite a newer subscription binding with an older unpaid mandate. Ambiguous remote operations remain blocked until reconciled; no exactly-once provider guarantee is claimed.

Local tests use fake credentials, mocked SDK state and a controlled HTTP server. Actual merchant Dashboard/webhook delivery, test checkout and plan IDs remain unverified. The dependency review reported 11 existing backend advisories (8 high, 3 moderate), in the HTML parser/development dependency chains. They were not silently changed during this billing task; dependency remediation requires separate compatibility review before production.


Website create/update validation is authenticated and rate limited to 20 expensive requests per owner per minute per process. Create keys are unique per owner and preserve original receipts; duplicate normalized URLs are unique among active/paused records. Capacity changes use transactions and a conditional owner write. Archive does not remove reports or receipt history. Distributed rate limits and global multi-instance request quotas remain future infrastructure controls.

## Untrusted parser isolation

Crawled HTML is analyzed only in disposable Node workers. A five-second parent timer terminates stalled analysis; AbortSignal cancellation also terminates it. Per-worker V8 limits are 64 MiB old generation, 16 MiB young generation and a 4 MiB stack. These limits do not cap total process resident memory, native allocations or aggregate multi-instance usage. Page/body and job concurrency bounds still apply. The parent waits for worker termination before releasing concurrency. Worker errors expose only sanitized failure codes/messages, with no raw HTML or parser stack. An unauditable homepage fails the run; internal-page failures remain explicit in report coverage.

The dependency advisories remain tracked: [parse5](https://github.com/advisories/GHSA-wp8c-jm64-5g84) and [domutils](https://github.com/advisories/GHSA-42h4-gpjh-8xhf). Parser isolation is a mitigation, not a sandbox against arbitrary native-code compromise or a substitute for dependency updates.


## Google performance integration

Only authenticated owners can read the additive performance results through existing audit endpoints. Current account, website ownership/status, plan capacity and registered URL are rechecked around provider processing. No client-provided Google report or permission is trusted. Approved typed schemas bound metrics/findings and reject non-finite measurements; raw provider JSON, screenshots and HTML are not persisted in performance fields.

Outbound Google hosts are fixed and HTTPS certificate validation remains enabled. Target URLs must pass the existing public URL/DNS restrictions before each Google call. Google performs its own remote page fetch; this does not route an unrestricted target request through the FlowPilot backend. No user cookies, bearer tokens or account data are forwarded to Google. The registered public homepage URL is shared with Google, so users should avoid sensitive URL paths or query data. Redirected Lighthouse destinations are normalized before storage.

Backend-only API keys are optional for PageSpeed and required only for direct CrUX fallback. Keys are redacted from structured logs and excluded from report serialization, frontend variables and AI input. Provider bodies/errors are sanitized; provider strings render as plain React text. AI receives minimized performance facts rather than Google instructions or raw response payloads.

Atomic private leases fence concurrent and obsolete writers. Successful device data survives retries; attempt, timeout, response-size, queue-concurrency and cooldown bounds limit cost and resource exhaustion. Limits are per process; aggregate quotas need coordination before horizontal scaling. Provider availability and missing field data never invalidate saved HTML reports. Existing parser dependency advisories and production email/hosting limitations remain open.


Demo preparation uses normal registration/login and a regular USER role. Verification sessions are logged out afterward. Private demo credentials remain outside the repository; existing configured credentials are preserved. No paid entitlement is granted by directly editing subscription state. Hosted access and payment demonstrations require the normal authorization and verified provider flow.


DNS_SERVERS is an explicit process-local resolver override, empty by default and validated as DNS IP addresses. It applies before MongoDB SRV/TXT resolution and does not alter operating-system DNS, TLS certificate verification or website SSRF checks. Use approved resolvers in managed environments; configured server counts, not credentials or database URLs, are logged.


Database-dependent requests await shared MongoDB initialization before entering account or billing handlers. Required unique/TTL indexes must be initialized additively with db:indexes before production traffic; DB_ENSURE_INDEXES defaults off in production and Mongoose autoCreate/autoIndex follow this flag. Existing constraints are preserved. Startup errors are logged through the sanitized failure logger and returned as DATABASE_UNAVAILABLE without credentials or driver diagnostics. Concurrent cold requests share initialization; no background jobs start in the direct HTTP export. Production configuration validation and existing authorization, CORS and CSRF checks remain enforced.


On Vercel, the platform-supplied VERCEL=1 enforces numeric one-hop Express proxy trust even with an obsolete TRUST_PROXY=false override. Missing/empty TRUST_PROXY also defaults to one hop in production; direct production deployments outside Vercel must explicitly select false or a reviewed address allowlist when appropriate. The true alias also means one hop; it never enables unrestricted Boolean trust. Direct/local mode defaults to false. Existing IP/CIDR allowlists remain supported. Rate limiters retain their default IP validation and IPv6 subnet grouping, use the bounded X-Forwarded-For resolution, and never adopt a user-supplied RFC Forwarded identity. Only the forwardedHeader diagnostic is disabled because Express intentionally ignores RFC Forwarded; all other limiter validators and quotas remain enabled. Vercel must remain the sole externally reachable ingress for the one-hop setting.


Well-known NAT64 destinations under 64:ff9b::/96 are accepted only when their embedded IPv4 is public unicast. All DNS records are still checked; non-public embedded destinations and local-use translation prefixes remain blocked. Connections retain the originally validated address and family. HTML robots responses are parsed for applicable rules; valid crawler exclusions and explicit HTTP denials remain enforced, and server/network failures do not become allow-all policies.
