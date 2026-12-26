# Architecture decisions

Last reviewed: 2026-12-26.

## Independent JavaScript applications

React/Vite provides a focused single-page frontend; Express owns the API. Separate package manifests, lockfiles and environment files allow independent development and dependency lifecycles within one repository. There is no root npm workspace, TypeScript migration or server-rendering framework.

Controllers remain thin. Services own business rules, models own persistence/indexes and providers isolate external transports. app.js is importable without database/network startup; server.js owns infrastructure and process lifecycle.

## MongoDB and authentication persistence

User and RefreshSession are explicit Mongoose models with typed fields, timestamps, email uniqueness and session expiry/revocation indexes. No arbitrary JSON/Mixed columns, subscription records or separate authoritative plan state were introduced.

Required authentication indexes are created additively before the HTTP listener opens. Startup fails if they cannot be created. No existing index is dropped through syncIndexes.

Standalone MongoDB is supported. Security-critical transitions use single-document compare-and-set operations rather than requiring multi-document transactions. authVersion on User is the authoritative invalidation boundary; cleanup of older session documents can safely lag.

## Registration and login retries

Authentication deliberately uses only User and RefreshSession. No separate request ledger or additional persistence model is needed for the current business requirements.

Registration relies on the database unique index for normalized email. Concurrent requests can create at most one account; subsequent requests return 409 EMAIL_ALREADY_REGISTERED rather than replaying the original response. If the first response is lost, the account may already exist: the user should try login. If account creation succeeds but session issuance fails, the API returns 503 REGISTRATION_SESSION_FAILED with an instruction to log in; it does not delete the account.

Login creates an independent session for every successful explicit request. If its response is lost and the user retries, another session can be created. An unused session remains until expiry or revocation; logout-all invalidates all older sessions. Neither registration nor login promises response replay or exactly-once session issuance.

Neither operation is automatically retried by the backend. The existing frontend query client disables mutation retries, and future account forms must use pending states to prevent duplicate submissions, preserve input after errors and avoid retry interceptors for these operations. Frontend account forms are not implemented yet.

This is an explicit exception to general create-request idempotency. Additional persistence requires a clear business requirement and approval; payment/webhook idempotency remains a separate requirement when those features exist.

## Password storage

bcrypt is reused from the existing stack, with asynchronous operations and 12 rounds by default. New passwords require at least 10 characters and no arbitrary composition rules. Input is not trimmed or transformed; passwords over 72 UTF-8 bytes are rejected instead of silently truncated.

A cached dummy bcrypt hash supports comparable verification work for nonexistent login accounts. It is generated from random test-independent input rather than being an account credential. Native bcrypt was verified locally.

## Access and refresh tokens

Access JWTs are returned in JSON and intended for frontend memory only. Refresh JWTs remain in an HttpOnly host-only cookie; only their SHA-256 hashes are stored. Tokens have distinct secrets/audiences, explicit HS256 restrictions, issuer verification, purpose claims, expiry and random identifiers.

One RefreshSession document represents a device/login family. Refresh expiry is bounded by its original absolute deadline, so rotation does not extend sessions indefinitely. Cookie lifetime uses the remaining session lifetime.

A successful rotation atomically matches identity, current hash, expected counter, authVersion, expiry and revocation state. A valid signed stale token revokes the family. Malformed/forged tokens and mismatched user/session identities do not revoke unrelated sessions.

Strict replay policy means simultaneous refreshes can revoke a session after one wins the rotation. The eventual frontend must serialize refresh work and coordinate browser tabs; the server does not weaken replay protection to accommodate concurrency bugs.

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

Agenda/MongoDB persistence remains planned, reusing the existing datastore without adding Redis solely for background work. No jobs, payment processing, crawler or AI calls run. Existing plan constants remain immutable backend policy without invented prices.

Frontend authentication, real email delivery, deployment/CI and broader infrastructure verification remain outstanding. A stopped/sleeping backend cannot perform continuous scheduled work.
