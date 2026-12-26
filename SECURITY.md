# Security

This document records implemented controls and outstanding requirements. The current implementation is not a claim of complete production readiness.

## Implemented API controls

- Helmet headers, disabled X-Powered-By, bounded JSON/URL-encoded bodies and a parameter limit.
- Exact credentialed CORS allowlists and approved request headers; no wildcard origins.
- Server-owned correlation IDs and structured sanitized error responses.
- Proxy trust disabled by default; configured proxies must use explicit IPs/CIDRs.
- General API limits plus authentication-specific IP/account/user controls.
- No-store responses for authentication, profiles and administrator routes, including errors.
- Strict allowlisted request schemas, normalized email and explicit public user serialization.
- No authentication secrets, password/reset hashes or refresh-token hashes in public user responses.

## Passwords and authentication

bcrypt uses asynchronous operations and a configurable work factor, default 12 and minimum 10 outside tests. New passwords require at least 10 characters, preserve spaces/case and must fit within 72 UTF-8 bytes. Password hashes are excluded from default queries/serialization; login retrieves them explicitly.

Access/refresh JWTs use separate secrets and audiences, explicit HS256 verification, issuer/purpose/expiry checks and random token identifiers. At least 32 UTF-8 bytes are required for each distinct signing secret outside tests. No production secret defaults or hardcoded account credentials exist.

Refresh tokens are only sent through HttpOnly host-only cookies. Persistence contains their SHA-256 hashes, session ownership, version, counter, expiry and revocation state. No plaintext refresh token is stored.

Every protected request checks current account status/authVersion and live session state, and loads roles from the database. Cookie refresh checks these independently. Regular users cannot access administrative endpoints or assign role/status/authVersion through request bodies.

Registration and login endpoints are enabled. Registration duplicates are rejected by the normalized email unique index. Neither operation is automatically retried or uses a request ledger. A lost registration response may require login, and an explicit login retry creates another independent session. See DECISIONS.md for the retry limitations. Future frontend forms must disable repeated submission while pending.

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

Database uniqueness, TTL indexes, refresh/reset races, live authorization, role checks, admin operations and real CLI/startup are verified by tests. Session TTL cleanup is not an authorization control; expiry is enforced by application queries. No multi-document transactions are required.

Rate-limit stores currently live in process memory and are not shared across replicas. Production recovery mail, configured-host/Atlas deployment, multi-instance rate limiting and healthy signal-draining behavior on Windows remain unverified or incomplete. See docs/VERIFICATION.md for exact results.

The pre-existing backend dependency audit reported 11 findings (3 moderate, 8 high), including the unused Cheerio/parser tree. No forced upgrades were applied. Recheck applicable advisories before crawling or deployment. The existing bcrypt native module now passes actual hashing/verification and CLI tests.

## Required for future features

Website crawling must block private/reserved/metadata IPv4/IPv6 targets, validate DNS and every redirect, prevent rebinding, enforce response/decompression/time/page/concurrency limits, respect robots.txt and avoid forwarding credentials across origins. No crawler exists.

Billing needs verified raw-body webhook signatures, durable event deduplication, payload-aware idempotency and transactional domain synchronization. No payment/webhook endpoint exists.

AI must treat crawled content as untrusted, isolate instructions from website data, validate provider outputs and prevent prompt injection from exposing credentials or invoking privileged operations. No AI integration exists.

Persistent jobs need leases, bounded work, priority, retries/backoff, recovery and idempotency. No jobs run; storage cannot make a sleeping/stopped backend execute work.

Frontend authentication and business-domain ownership/subscription enforcement must accompany their eventual features rather than being represented as completed now.
