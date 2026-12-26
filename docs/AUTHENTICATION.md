# Authentication and account management

## Current scope

User and RefreshSession persistence, registration/login endpoints, JWT issuance/verification, atomic refresh rotation, replay revocation, logout, password recovery/change, profiles and administrator management are implemented and tested against MongoDB. These are the only authentication models.

Frontend account screens are documented in FRONTEND.md. Payment/subscription state, crawler and job scheduler remain unimplemented.

## Routes

All paths are relative to /api/v1.

| Method | Path | Authorization | State |
| --- | --- | --- | --- |
| POST | /auth/register | Public + CSRF | Implemented; 201 |
| POST | /auth/login | Public + CSRF | Implemented; 200 |
| POST | /auth/refresh | Refresh cookie + CSRF | Implemented |
| POST | /auth/logout | Verified cookie or optional bearer token + CSRF | Implemented; repeated logout is safe |
| POST | /auth/forgot-password | Public + CSRF | Implemented |
| POST | /auth/reset-password | Public + CSRF | Implemented |
| GET | /auth/me | Bearer | Implemented |
| POST | /auth/logout-all | Bearer + CSRF | Implemented |
| POST | /auth/change-password | Bearer + CSRF | Implemented |
| PATCH | /users/me | Bearer + CSRF | Implemented |
| GET | /admin/users | ADMIN bearer | Implemented |
| GET | /admin/users/:userId | ADMIN bearer | Implemented |
| PATCH | /admin/users/:userId/status | ADMIN bearer + CSRF | Implemented |

Existing health/readiness routes are unchanged. Sensitive routes and their errors use Cache-Control: no-store. API responses retain the existing success/error envelopes.

## Persistence models

| Model | Typed fields | Indexes |
| --- | --- | --- |
| User | name, email, passwordHash, role, status, authVersion, lastLoginAt, passwordChangedAt, passwordReset.tokenHash, passwordReset.expiresAt, disabledAt, createdAt, updatedAt | Unique normalized email; createdAt/_id listing order; sparse reset-token hash |
| RefreshSession | userId, currentTokenHash, authVersion, rotationCounter, userAgent, lastUsedAt, expiresAt, revokedAt, revokeReason, createdAt, updatedAt | userId/revokedAt/authVersion/expiresAt lookup; expiresAt TTL |

MongoDB supplies internal ObjectIds. There is no additional display-ID scheme. Password/reset/session hashes are excluded from default queries and public serialization. Reset state is a typed embedded schema rather than an arbitrary JSON field. TTL cleanup may lag; every authorization/refresh query enforces expiry independently.

## Requests and responses

Every authentication mutation requires X-FlowPilot-CSRF: 1. Browser requests must use a configured Origin; requests with browser fetch metadata and no Origin are rejected. Non-browser tools may omit Origin but still need the custom header. Body-bearing requests require application/json. Approved CORS headers are Content-Type, Authorization and X-FlowPilot-CSRF.

The register/login request contracts are name/email/password and email/password respectively. Registration returns 201 and login returns 200, with data.user, data.accessToken and data.expiresIn (seconds). Refresh credentials are sent only through the cookie; internal authVersion and session metadata are never serialized. No idempotency header is required.

Other request bodies:

- refresh, logout and logout-all: empty body or {}.
- forgot-password: { email }.
- reset-password: { token, password }.
- change-password: { currentPassword, newPassword }.
- users/me: { name } only.
- account status: { status: ACTIVE | DISABLED } only.

Unknown fields are rejected. Names are trimmed and limited to 2–100 characters, emails are normalized and limited to 254 characters, and new passwords retain all input bytes with a minimum of 10 characters and maximum of 72 UTF-8 bytes. No uppercase/symbol composition rule is imposed.

Public users contain only id, name, email, role, status and createdAt. Email changes and role changes are not public profile operations.

## Registration and login retry behavior

Registration relies on the unique normalized email index. Repeating the request returns 409 rather than the original response; a lost response may mean the account exists already. Login is the recovery path. When account creation succeeds but session issuance fails, registration returns 503 REGISTRATION_SESSION_FAILED and instructs the user to log in.

Each successful login creates an independent session. An explicit retry after a lost response may therefore leave another session until expiry or logout-all. There is no request ledger or exactly-once session issuance guarantee.

No registration/login request is automatically retried. Frontend mutation retries are disabled; forms disable submission while pending and preserve entered values after errors. Full rationale is in DECISIONS.md.

## Token and session lifecycle

Access JWTs use HS256, a dedicated secret/audience, configured issuer, sub/sid/ver/typ/jti/iat/exp claims and a 15-minute default expiry. Refresh JWTs use a separate secret/audience, refresh purpose, rotation counter and absolute session expiry (seven days by default).

Only the current refresh-token SHA-256 hash is stored. A RefreshSession document identifies one session family; independent logins create independent families. The cookie is HttpOnly, host-only, scoped to /api/v1/auth and SameSite=Lax by default. Its remaining lifetime shrinks toward the original session deadline. Production cookies are Secure.

Rotation compares session ID, user ID, current hash, rotation counter, authVersion, revocation state and expiry in one MongoDB conditional update. A valid stale signed token revokes the family. Random malformed tokens and mismatched session identities do not revoke unrelated sessions. Concurrent use of one token allows at most one rotation and may then revoke that family under strict replay detection.

Every protected request checks current user status/authVersion and live session state. Logout therefore invalidates the family's existing access tokens. Logout-all/password changes/resets/disable increment authVersion; cleanup only revokes sessions with an older version. Newer sessions remain valid even if cleanup is delayed.

Authentication is not automatically restored after a password reset or change.

## Password recovery and development email

Reset credentials use 32 random bytes, SHA-256 storage and a 15-minute expiry. Reset consumption is a conditional update that checks hash, expiry, active status and authVersion while replacing the password, clearing the token and incrementing the version. Only one concurrent reset can succeed.

Forgot-password always returns the same generic public result. Disabled users do not receive links. Provider failure is logged safely and does not expose account existence.

EMAIL_PROVIDER=console does not deliver email. ALLOW_CONSOLE_RESET_LINKS=false disables reset-link output. For deliberate local development, set it to true and restart: the console transport prints the link outside normal structured logs. It is not allowed in production. A real delivery adapter is still required for production password recovery.

Links use the trusted FRONTEND_URL and /reset-password#token=..., not the request Host header. The frontend captures the fragment in memory, removes it from browser history, submits the token in the JSON body and avoids logging it. Reload after removal offers a new-link action; reopening a legitimate fragment in the same tab is supported.

## Administrator controls

List queries support page (default 1), limit (default 20, maximum 100), search, status and role. Search is escaped as literal text. Results sort by createdAt descending and _id descending. Pagination metadata includes page, limit, total and totalPages.

Administrators may manage only USER account status. Self-management and changes to ADMIN accounts are forbidden. Repeated identical changes do not increment authVersion again. Disabling clears recovery state and invalidates older sessions; reactivation never restores those sessions.

Use npm.cmd run admin:create with explicitly supplied ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD. The CLI rejects duplicate email and never promotes an existing account. See README.md for secure local input.

## Initial rate limits

| Operation | Limit |
| --- | --- |
| Registration | 10 / 15 minutes / IP |
| Login | 10 failed attempts / 15 minutes / IP and normalized account |
| Forgot password | 5 / 15 minutes / IP and one per account per 60 seconds |
| Reset password | 10 / 15 minutes / IP |
| Refresh | 30 / minute / IP |
| Change password | 5 / 15 minutes / authenticated user |

Limits are configurable through AUTH_* settings. General rate limiting also applies. Stores are currently process-local; multiple replicas need a shared strategy. No permanent account lockout is introduced.

## Manual requests

Start the backend with MongoDB and valid configuration. No default credentials are provided.

```powershell
curl.exe http://localhost:5000/api/v1/health
curl.exe http://localhost:5000/api/v1/ready
curl.exe http://localhost:5000/api/v1/auth/me -H "Authorization: Bearer $env:FLOWPILOT_ACCESS_TOKEN"
curl.exe -X POST http://localhost:5000/api/v1/auth/refresh -H "X-FlowPilot-CSRF: 1" -H "Origin: http://localhost:5173" -b "flowpilot_refresh=$env:FLOWPILOT_REFRESH_TOKEN"
curl.exe -X POST http://localhost:5000/api/v1/auth/logout -H "X-FlowPilot-CSRF: 1" -H "Authorization: Bearer $env:FLOWPILOT_ACCESS_TOKEN"
```

For JSON bodies in PowerShell, serialize an object and pass the result to Invoke-RestMethod rather than placing passwords in shell history:

```powershell
$headers = @{ 'X-FlowPilot-CSRF' = '1'; Origin = 'http://localhost:5173' }
$body = @{ email = Read-Host 'Account email' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/auth/forgot-password -Headers $headers -ContentType application/json -Body $body
```

Never print or commit real tokens, passwords or cookie jars. The examples use process variables only; the web frontend must use memory and HttpOnly cookies.


A registration/login sequence that keeps credentials out of shell history and response output:

```powershell
$headers = @{ 'X-FlowPilot-CSRF' = '1'; Origin = 'http://localhost:5173' }
$accountName = Read-Host 'Name'
$accountEmail = Read-Host 'Email'
$passwordInput = Read-Host 'Password' -AsSecureString
$accountPassword = [System.Net.NetworkCredential]::new('', $passwordInput).Password
$registrationBody = @{ name = $accountName; email = $accountEmail; password = $accountPassword } | ConvertTo-Json
$registered = Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/auth/register -Headers $headers -ContentType application/json -Body $registrationBody -SessionVariable browserSession
$headers.Authorization = 'Bearer ' + $registered.data.accessToken
$profile = Invoke-RestMethod -Uri http://localhost:5000/api/v1/auth/me -Headers $headers
$rotated = Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/auth/refresh -Headers $headers -WebSession $browserSession
$headers.Authorization = 'Bearer ' + $rotated.data.accessToken
$loggedOut = Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/auth/logout -Headers $headers -WebSession $browserSession
$loginBody = @{ email = $accountEmail; password = $accountPassword } | ConvertTo-Json
$loggedIn = Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/auth/login -Headers $headers -ContentType application/json -Body $loginBody -WebSession $browserSession
Remove-Variable accountPassword,passwordInput,registrationBody,loginBody
```

Exercise the remaining flows using the request bodies above and the route table. Supply the current access token for profile/password/logout-all operations, an administrator token for admin routes, and the development-console token for reset. Old access tokens must fail after logout, password reset/change or disable; a reactivated account requires a fresh login.


Additional request examples use credentials supplied through local process variables. Obtain a fresh access token after changing/resetting a password, logging out or disabling an account. Run these as separate checks rather than one uninterrupted script.

```powershell
$authHeaders = @{ 'X-FlowPilot-CSRF' = '1'; Origin = 'http://localhost:5173'; Authorization = 'Bearer ' + $env:FLOWPILOT_ACCESS_TOKEN }
$profileBody = @{ name = 'Updated Name' } | ConvertTo-Json
Invoke-RestMethod -Method Patch -Uri http://localhost:5000/api/v1/users/me -Headers $authHeaders -ContentType application/json -Body $profileBody

$changeBody = @{ currentPassword = $env:FLOWPILOT_CURRENT_PASSWORD; newPassword = $env:FLOWPILOT_NEW_PASSWORD } | ConvertTo-Json
$changed = Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/auth/change-password -Headers $authHeaders -ContentType application/json -Body $changeBody

$resetBody = @{ token = $env:FLOWPILOT_RESET_TOKEN; password = $env:FLOWPILOT_NEW_PASSWORD } | ConvertTo-Json
$reset = Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/auth/reset-password -Headers $headers -ContentType application/json -Body $resetBody

$allLoggedOut = Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/v1/auth/logout-all -Headers $authHeaders

$adminHeaders = @{ 'X-FlowPilot-CSRF' = '1'; Origin = 'http://localhost:5173'; Authorization = 'Bearer ' + $env:FLOWPILOT_ADMIN_ACCESS_TOKEN }
$users = Invoke-RestMethod -Uri 'http://localhost:5000/api/v1/admin/users?page=1&limit=20&role=USER' -Headers $adminHeaders
$user = Invoke-RestMethod -Uri ('http://localhost:5000/api/v1/admin/users/' + $env:FLOWPILOT_USER_ID) -Headers $adminHeaders
$statusBody = @{ status = 'DISABLED' } | ConvertTo-Json
$disabled = Invoke-RestMethod -Method Patch -Uri ('http://localhost:5000/api/v1/admin/users/' + $env:FLOWPILOT_USER_ID + '/status') -Headers $adminHeaders -ContentType application/json -Body $statusBody
Remove-Variable changeBody,resetBody -ErrorAction SilentlyContinue
```

For replay verification, retain an old refresh cookie in a process variable, rotate once, then explicitly submit the old cookie once. Expect 401 TOKEN_REUSE_DETECTED and family revocation; even the replacement credentials must then fail. Use a disposable local account and session for this check.

## Frontend integration contract

Use Axios with credentials, the custom header on mutations and Authorization: Bearer for protected calls. Use React Hook Form and Zod, show field errors, preserve input after failures and disable submission while pending. Registration/login mutations must keep retry disabled and must not be replayed by interceptors. Keep access tokens in memory. Restore sessions through refresh and then /auth/me. Use a single in-flight refresh and coordinate tabs where feasible. Do not retry refresh blindly: strict replay protection intentionally fails closed. The implemented frontend clears client state after logout or unrecoverable session failure and redirects to login. See FRONTEND.md for cross-tab coordination, eligible expiration replays and failed sign-out recovery.

Prefer a same-origin /api deployment proxy. Cross-site SameSite=None requires HTTPS and the same CSRF checks, and may still be blocked by browser third-party cookie policy.
