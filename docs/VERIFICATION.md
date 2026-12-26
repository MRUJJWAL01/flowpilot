# FlowPilot verification

Date: 2026-12-26 (Asia/Calcutta).

## Current results

| Check | Actual result |
| --- | --- |
| Backend npm.cmd run lint | PASS, exit 0 |
| Backend npm.cmd test | PASS: 158 tests, 0 failed, 0 skipped, 14 files |
| Frontend npm.cmd run lint | PASS, exit 0 |
| Frontend npm.cmd run build | PASS, exit 0; entry bundle 354.96 kB before gzip; no size warning |
| OpenAPI YAML | Parsed successfully; 15 paths and 174 local references resolved |
| Authentication models | Only User and RefreshSession |
| Isolated database | Actual MongoDB 7.0.14 process; temporary named loopback test database |
| Actual server.js startup | Connected to the isolated database, created required indexes, then served health/readiness with 200 |
| Actual administrator CLI | Created ADMIN, rejected existing USER email, did not promote it or expose credentials |
| Live server account flow | Registration, login, profile, refresh rotation, stale-token rejection, logout, reset, admin listing and disable passed |
| Secrets and generated output | Ignore checks passed; no real environment file created/overwritten |
| Deployment, upload, remotes, commit or push | None |

The backend is JavaScript executed directly by Node; no backend compilation/build script exists. Backend validation uses lint, unit/integration tests and actual startup/CLI execution.

## Automated coverage

The four existing foundation files remain, covering health/readiness, error normalization and production sanitization, immutable plans, environment validation, CORS/proxy handling, rate limits, request IDs and response envelopes.

Authentication coverage adds:

- auth.test.js and authHttp.test.js: normalized and sanitized registration, unique email index under concurrency, duplicate 409 responses, strict request validation, CSRF, login credentials/status, independent login sessions and recovery after partial registration failure.
- passwordHash.test.js and token.test.js: actual native bcrypt hashing/verification, byte limits, preserved input, independent salts, token purpose/algorithm/issuer/audience/claims and expired/invalid credentials.
- session.test.js: hashed refresh storage, TTL index, absolute expiry, atomic rotation races, replay family revocation, unrelated-session protection, missing/revoked/expired/disabled/stale sessions, current logout, independent sessions and logout-all.
- authorization.test.js: live user/session/version checks, database roles, public serialization and name-only profile updates.
- password.test.js: generic recovery, hashed expiring credentials, trusted links, provider failures, single-use and concurrent reset, current-password checks, atomic password changes and authoritative version invalidation despite cleanup failure.
- admin.test.js: listing/pagination, escaped literal search, query/identifier validation, role enforcement, disable/reactivate, repeat status requests, administrative-account restrictions and secure administrator initialization.
- authSecurity.test.js: CSRF/origin/content-type checks, credentialed preflight, rate-limit errors, cookie settings, strong configuration and structured credential redaction, including multiline failure messages.
- entrypoints.test.js: actual administrator CLI and a child server.js process using the isolated database, including live HTTP account/session/recovery/admin flows and log checks. Development-console reset output is explicitly enabled only for this test and captured internally.

External email delivery is isolated at its provider boundary. Security-critical state transitions run against MongoDB rather than fully mocked persistence. The actual server smoke test also exercises the explicit development-console transport. No real email, payment or AI provider is called.

## Test database safety

The default test setup launches mongodb-memory-server with MongoDB 7.0.14 and a random flowpilot_test_ database name. This is a real disposable MongoDB process, not an in-memory JavaScript persistence mock.

An optional TEST_MONGODB_URI must identify a loopback mongodb URI without credentials and a database name starting with flowpilot_test_. Tests never use the normal application MONGODB_URI. Cleanup removes only User and RefreshSession documents inside the verified test database; teardown closes connections and stops the temporary server.

The normal application database connector refuses NODE_ENV=test. Test helpers own the isolated connection; startup/CLI tests deliberately launch child development processes with that verified test URI.

The package's default MongoDB binary failed on this Windows device. MongoDB 7.0.14 was downloaded and successfully used. A first run on another device may need network access for its binary. If the test server cannot start, integration cases are explicitly skipped; such a run must be reported as unverified rather than equivalent to the result above.

## Frontend and previous browser checks

The frontend remains the connectivity screen; authentication pages were outside this implementation's scope. Its existing mutation defaults have retry disabled. No account form, token storage or refresh coordinator is claimed as implemented.

The earlier browser verification passed nine checks for real health connectivity, loading/error/retry states, mobile overflow, unknown-route navigation and absence of uncaught browser errors. Those browser checks were not repeated during authentication work because the frontend source was unchanged. Frontend lint/build were rerun successfully.

## Environment and dependencies

Node 24.18.0 and npm 12.0.2 were used. npm.cmd avoids the device's npm.ps1 execution-policy restriction without changing execution policy.

The authentication work adds mongodb-memory-server as a backend development dependency. Existing runtime dependency versions and separate frontend/backend lockfiles are retained. bcrypt's existing native module was exercised successfully by actual password and CLI tests.

The pre-existing backend audit reported 11 findings (3 moderate, 8 high); the earlier production-only audit reported 9 (1 moderate, 8 high), associated with the Cheerio/parser tree. No forced dependency upgrades were applied. These are recorded findings, not a claim that a fresh vulnerability audit passed.

The installed Postman CLI is version 1.74.0; its status command is unsupported. The local OpenAPI contract and repeatable Supertest/live-server assertions are saved without creating an external workspace.

Ignore rules cover dependencies, environment secrets, dist, logs, coverage and temporary artifacts. Both .env.example files remain eligible for tracking. The repository has one Git root, independent application manifests and no root npm workspace.

## Remaining limitations

- Production email delivery is unimplemented. The console transport does not deliver mail; reset-link printing requires explicit development opt-in and is rejected in production.
- Frontend authentication forms and cross-tab single-flight refresh coordination remain unimplemented. They must prevent duplicate submissions while pending and avoid automatic registration/login/refresh retries.
- Registration has unique-email protection rather than response replay. A lost registration response may require login; an explicit login retry may create another session. See DECISIONS.md.
- Rate-limit stores are process-local. Multi-replica enforcement needs a shared strategy.
- Actual HTTPS, browser cookie/CSRF behavior behind the deployment proxy, configured-host/Atlas operation and production infrastructure have not been verified.
- Windows child-process termination does not prove graceful signal-driven request draining. Healthy Ctrl+C/SIGTERM shutdown still requires platform-specific verification.
- Billing, crawling, scheduling and AI features remain outside scope.

Manual API commands, environment requirements, model fields, all account endpoints and lifecycle details are in AUTHENTICATION.md and README.md. No deployment was performed.
