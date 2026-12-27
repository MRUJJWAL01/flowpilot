# Frontend application

## Routes

| Route | Behavior |
| --- | --- |
| / | Waits for session verification, then redirects to dashboard or sign-in |
| /login | Public-only sign-in with safe intended-destination handling |
| /register | Public-only registration |
| /forgot-password | Generic password recovery request |
| /reset-password | Recovery link consumption; accessible even when already signed in |
| /dashboard | Protected account summary and actual subscription entitlements |
| /settings | Protected profile, password and session controls |
| /billing | Protected plans, local mock checkout and cancellation |
| /403 | Access-denied page |
| /404 and unmatched paths | Not-found page |

Navigation exposes Dashboard, Websites, Billing and Settings, with Admin and User management for administrators. Website Details reuses audit/history/AI modules and server-owned plan restrictions.

## Architecture

- api/authClient.js owns credentialed JSON transport, CSRF headers and normalized failures. It never automatically refreshes or retries.
- api/apiClient.js attaches the current in-memory access credential, checks session generations and permits one eligible expiration replay.
- api/apiErrors.js preserves status, stable code, field errors, request ID and Retry-After while providing concise messages.
- services/tokenStore.js contains only getAccessToken, setAccessToken and clearAccessToken; no persistent browser storage is used.
- services/authSession.service.js owns the authoritative session snapshot, refresh/initialization promises, cookie-operation queue, cross-tab events and stale-response checks.
- context/AuthContext.jsx exposes that snapshot through useSyncExternalStore and stable actions. The current user is not duplicated in a persisted query cache.
- features/auth contains account request schemas, authentication forms and pages.
- features/settings contains name-only profile and password forms; successful profile changes update the shared current user. Profile and Password use separate form sections, with Sessions alongside on wide screens and stacked below on mobile. Existing validation, read-only email, pending controls and sign-out confirmation are preserved. Settings verification on 2026-12-28 passed all ten existing interaction tests, frontend lint and the production build; isolated Chrome checks at 320, 390, 768, 1024 and 1440 pixels found no horizontal overflow or runtime errors and verified confirmation focus restoration.
- components/ui contains controls used by these screens. Shared form fields, notices, layouts and guards live near their consumers.
- routes contains protected, public-only and role guards. Roles come from backend user responses; client guards never replace server authorization.

Larger pages are lazy-loaded. Validation dependencies are split into a separate production chunk. React Query remains available for future data modules with no mutation retries or persistence. Private caches are canceled and cleared on sign-out and account switching.

## Session lifecycle

Initial application loading has INITIALIZING, AUTHENTICATED, UNAUTHENTICATED and ERROR states. A module-owned promise prevents duplicate initialization during React StrictMode remounts. Restoration refreshes through the HttpOnly cookie, stores the returned access credential in memory, then loads /auth/me before rendering protected content.

An absent/invalid session clears authentication. Temporary connection failures show an explicit retry action rather than redirecting immediately to sign-in. If refresh succeeded but current-user loading failed, retry reuses the credential already in memory. The application neither reads the refresh cookie nor decodes JWT claims as authorization.

Login and registration use their actual backend response. Each is sent once per explicit submission; pending state plus an immediate submission guard prevents duplicate requests. Lost registration responses may require login, and an explicit login retry can create an independent session. See DECISIONS.md.

Only ACCESS_TOKEN_EXPIRED with HTTP 401 qualifies for automatic authentication renewal. Concurrent eligible requests share a single refresh promise; a late response sent with an older access credential reuses the credential already renewed. Each original request can replay at most once.

GET/HEAD/OPTIONS may replay. A mutation must explicitly opt in with authRetrySafe and receive the stable pre-operation authentication rejection. Current profile/password requests meet that condition. Network failures, ordinary 403 responses, invalid credentials and revoked/disabled sessions do not trigger mutation replay. The authentication transport itself is never intercepted recursively.

Every private response is checked against a session generation. Sign-out or account switching advances that generation, preventing older refresh/login/profile responses from restoring or exposing the previous user's account.

## Cross-tab behavior

Cookie-changing work is queued within a tab and performed inside an exclusive browser Web Lock where supported. Refresh starts only after acquiring the lock and rechecking the current session generation. Different tabs then use the current browser-managed cookie sequentially without sharing refresh credentials. Pending lock acquisition is bounded by VITE_API_TIMEOUT_MS and presents an explicit retry on timeout. If browser locking is denied before acquisition, the operation uses the local queue; a business/request failure after acquisition is never rerun through that fallback.

BroadcastChannel carries only event type and an ephemeral sender identifier: SESSION_CHANGED, SIGNED_OUT and PROFILE_CHANGED. It never carries access/refresh credentials or user profile data. Another tab verifies its own session after login, clears local state after sign-out and fetches updated profile data after a profile event. Subscriptions are removed during provider cleanup.

Web Locks require a supported secure context; localhost development is supported by modern browsers. Production must use HTTPS. Without Web Locks the per-tab queue still prevents local duplication, but simultaneous tabs can trigger strict backend replay revocation. Without BroadcastChannel there are no immediate cross-tab state notifications. Backend state checks remain authoritative; sign-in or reload recovers after a rejected session. No storage-based lock or persisted authentication flag is used.

Reference: [Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) and [Broadcast Channel API](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API).

## Sign-out and password recovery

Sign-out clears local credentials and private cached data immediately, notifies other tabs and waits for cookie-operation serialization before calling the backend. A pending refresh cannot restore the previous session. If server sign-out fails, the sign-in screen distinguishes local cleanup from unconfirmed server revocation and offers an explicit retry. JavaScript cannot clear the HttpOnly cookie itself.

Logout-all requires confirmation. If its access credential has expired, the coordinator can renew solely to complete the authentication-rejected revocation request; it does not restore the signed-out application state. Network failures are never treated as successful server revocation.

After successful password reset/change, local state is cleared, other tabs are notified and fresh sign-in is required. Recovery links follow /reset-password#token=...; credentials are captured in memory and the fragment is removed from history. StrictMode and a new recovery fragment opened in the same tab are supported. Reload after removal has no retained recovery credential and offers a new-link action.

The backend console email provider does not deliver email. For deliberate development only, configure EMAIL_PROVIDER=console and ALLOW_CONSOLE_RESET_LINKS=true on the backend, then open the legitimate printed link. Do not copy recovery credentials into documentation or issue trackers. Production delivery still requires a real provider.

## Validation and errors

All account forms use React Hook Form and Zod:

- Name: trimmed Unicode text, 2–100 characters.
- Email: trimmed/lowercased valid format, maximum 254 characters.
- New password: at least 10 JavaScript string characters, maximum 72 UTF-8 bytes measured with TextEncoder; never trimmed.
- Current/login password: required, at most 72 UTF-8 bytes.
- Confirmation: exact match; omitted from backend payloads.
- Password change: new password differs from current password.
- Profile: name only; read-only email is separate from submitted values. Unchanged saves are disabled.

Backend field errors map to matching inputs; duplicate email and incorrect current password have field-specific handling. Global errors appear once inline. Retry-After is retained and form buttons respect applicable cooldowns. Password visibility toggles preserve values; failed requests preserve input. Successful sensitive operations clear password form values.

## Interface and accessibility

A restrained light theme centralizes colors in Tailwind CSS tokens. Shared inputs/buttons have consistent heights, visible keyboard focus, disabled and pending states, associated labels, described validation messages and appropriate autocomplete. The original SVG wordmark icon is used consistently.

The authenticated layout uses a 240px desktop sidebar, a 64px header and responsive content spacing. Native dialog plus an explicit keyboard focus loop provides mobile navigation and confirmation semantics, focus containment, Escape cancellation and focus restoration. Menus support arrow keys, Home/End, outside interaction and Escape. Reduced-motion preferences are respected.

No connectivity diagnostics, fake notifications, theme switches, promotional panels, placeholder navigation or fabricated charts are included.

## Local setup

Run backend and frontend independently:

```powershell
cd backend
npm.cmd ci
npm.cmd run dev
```

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Configure MongoDB and independent signing secrets on the backend as described in README.md. The frontend requires no payment, AI, database or signing secret.

| Setting | Default / purpose |
| --- | --- |
| VITE_API_BASE_URL | /api/v1 |
| VITE_API_TIMEOUT_MS | 10000 milliseconds |
| DEV_API_PROXY_TARGET | http://127.0.0.1:5000; Vite development server only |

Vite listens on port 5173 and proxies /api to the selected development backend. Keep FRONTEND_URL=http://localhost:5173 on the backend when using that browser origin. For direct requests, set VITE_API_BASE_URL=http://localhost:5000/api/v1 and keep the exact frontend origin in the backend allowlist.

Production hosting needs HTTPS, a same-origin /api reverse proxy and an index.html history fallback. The Vite development proxy is not a production server. Cross-site cookies may remain subject to browser third-party cookie restrictions; never disable CSRF to bypass them.

## Checks

```powershell
cd frontend
npm.cmd run lint
npm.cmd test
npm.cmd run build
cd ../backend
npm.cmd run lint
npm.cmd test
```

The frontend suite uses Vitest, React Testing Library, User Event, jsdom and jest-dom with controlled API mocks. These verify interaction and coordination behavior, not live backend deployment.

The optional real-browser verification uses an isolated temporary MongoDB process, the actual server.js, a dedicated Vite port and a fresh Chrome profile:

```powershell
cd backend
node scripts/verifyFrontend.js
```

Chrome defaults to the Windows installation path; CHROME_PATH can select another installed executable. This check needs the frontend/backend development dependencies, Chrome and an available MongoDB binary. It uses only a generated flowpilot_test_browser_ database and ephemeral credentials, captures development recovery output internally and stops its owned processes. It preserves any existing dev server. Screenshots and a result JSON are saved in a temporary directory; the browser profile is removed after teardown.

Exact results, limitations and unverified infrastructure are recorded in VERIFICATION.md.

## Billing

features/billing owns validated API responses, subscription/plan queries, price formatting, plan cards, mock checkout and cancellation. Shared application layout, cards, buttons, alerts and dialogs are reused. Prices come from the backend as integer paisa and are divided by 100 only for display.

Billing mutations use client-generated command keys, immediate pending guards and disabled controls. Ambiguous failures can be explicitly retried with the same in-memory key. Confirmation retries keep their selected outcome; no query-client mutation retry runs. A confirmed pre-business ACCESS_TOKEN_EXPIRED rejection may use the existing one-time session-renewal replay with the same command key. Successful operations invalidate the user-scoped subscription query. Account switching/sign-out still clears private query state.

The dashboard reads current subscription entitlements rather than inventing counts. Mock mode is labelled and requests no card fields or external credentials. See BILLING.md for backend contracts and lifecycle limits.

## Audit report panel

features/audit provides validated read/queue requests and AuditPanel mounted in Website Details and report routes. It displays real scores/metrics, severity filters, history, terminal failures and safe AI text. Website health and Google PageSpeed results use accessible score rings with numeric values and explicit missing-data states. Keyboard-accessible Mobile/Desktop tabs keep Lighthouse measurements separate by device. Real-user CrUX metrics retain their page/origin scope and p75 ratings. Findings expand for evidence and recommended fixes; duplicate descriptions are omitted, and crawled-page metrics remain available in an expandable table. Schedule timestamps are not repeated when their displayed times match. Desktop and mobile layout checks use isolated local fixtures rather than production accounts or provider requests. Verification on 2026-12-28: frontend lint, all 138 tests across 17 files and the production build passed. Headless Chrome checks at 1440, 768, 390 and 320 pixels found no horizontal overflow or runtime errors; device switching passed. Regression coverage includes keyboard tabs, expandable findings/page metrics, measured zero versus missing scores and duplicate schedule timestamps.

## Dashboards and administration

Dashboard reads owner-scoped persisted website/audit statistics, latest valid scores, plan limits and entitled AI counts. Admin routes retain role guards, safe account projection and confirmation flows. Website forms use RHF/Zod, preserve failed input and disable duplicate submissions.