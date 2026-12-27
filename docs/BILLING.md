# Billing

## Core contract

Billing uses local mock checkout. No money is collected, no card details are requested and no external payment account is needed. All displayed prices are configurable mock prices, expressed in integer paisa over the API.

All routes use /api/v1/billing, live bearer authentication and no-store responses. Requests reject unknown body, query and route fields. Mutations require the existing CSRF header/origin checks plus a client-generated Idempotency-Key (1–128 printable ASCII characters without spaces).

| Method | Route | Body | Result |
| --- | --- | --- | --- |
| GET | /plans | — | mode, currency and three server-priced plans with entitlements |
| GET | /subscription | — | effective subscription and entitlements; missing records resolve to Free |
| POST | /checkout | { plan: PRO or BUSINESS } | immutable mock checkout quote; HTTP 201 |
| POST | /checkout/:checkoutId/complete | { outcome: SUCCEEDED, FAILED or CANCELLED } | outcome and subscription snapshot; HTTP 200 |
| POST | /cancel | {} | subscription snapshot after immediate return to Free; HTTP 200 |

Responses use the existing success/error envelopes. Unknown or another user's checkout returns 404. Invalid plans/keys return 400. Reusing a request key with a different payload, changing a completed checkout's outcome, an expired checkout or a stale subscription revision returns 409. There is no public mock webhook receiver: only the authenticated completion route can produce mock events. A redirect or browser-provided price/status cannot activate access.

Matching request retries return the original typed receipt, even if a later command changed the account. Read /subscription for current state. A checkout can complete once; a new command key cannot change its outcome. Failed/cancelled checkout leaves existing subscription access unchanged.

## Storage and local setup

Subscription has a unique userId index. BillingEvent stores typed command/event receipts with a unique (provider, providerEventId) index; identifiers scope each key to user and operation. No additional authentication model or fields are added. No card data, credentials or arbitrary JSON/Mixed payloads are persisted.

Subscription updates, checkout consumption and receipts share a MongoDB transaction. Billing writes require Atlas or a local replica set, including a single-node replica set. Authentication and Free reads continue to work on standalone MongoDB; billing writes return BILLING_REQUIRES_REPLICA_SET / 503 there. Required indexes are created additively with npm run db:indexes before production traffic. DB_ENSURE_INDEXES defaults off in production and on locally; explicit true enables startup index creation.

Configure backend/.env:
```dotenv
BILLING_PROVIDER=mock
MOCK_PRO_PRICE_PAISA=100000
MOCK_BUSINESS_PRICE_PAISA=250000
```

These defaults are mock pricing, not published commercial prices. Mock mode needs no external key. Razorpay is the supported external test subscription provider; setup, signed webhooks, invoice verification and recovery are described in RAZORPAY.md. Stripe configuration is ignored and its unused SDK is removed.

For local MongoDB, initialize a dedicated replica set using MongoDB's supported deployment procedure and set MONGODB_URI to its URI with replicaSet configured. Do not run tests against that application database. Automated integration tests create their own disposable replica set.

## Lifecycle and entitlements

A newly registered or existing account without a subscription receives Free through the authoritative entitlement fallback, without changing registration responses or writing during reads. PLANS is the source of truth for website limits, minimum intervals, AI and queue priority.

A successful mock checkout starts one calendar month of access. There is no automatic renewal, proration or real charge. Upgrades/downgrades take effect immediately after confirmed server-side completion. Cancellation returns to Free immediately and preserves records. Expired, pending or past-due paid access resolves to Free.

Future website creation must enforce its limit atomically with creation, using a trusted database count. A separate count followed by insertion is insufficient. Downgrades must preserve records/history, keep the oldest allowed websites active, pause excess records, raise incompatible audit intervals and apply the current AI/queue policy to subsequent jobs. The audit scheduler and AI already enforce current entitlements. Capacity reconciliation now reuses audit policy; the actual Website model/lifecycle module is still absent, so real website persistence integration remains unverified.

## Manual use

Open Billing, select a paid plan and complete the labelled mock checkout. Failure/cancellation controls exercise their respective outcomes without changing existing access. Switch plans through a new checkout; choose Free or Cancel subscription for immediate cancellation. Reload to verify server-backed state. Ambiguous request failures can be explicitly retried with the same in-memory command key; no mutation is automatically retried by the query client.

## Commands and focused verification

Start the applications in separate terminals:
```powershell
cd backend
npm.cmd run dev
```
```powershell
cd frontend
npm.cmd run dev
```

Focused automated checks:
```powershell
cd backend
npm.cmd test -- tests/billing.test.js tests/plans.test.js tests/authHttp.test.js tests/foundation.test.js tests/entrypoints.test.js
npm.cmd run lint
node scripts/verifyFrontend.js --billing-only
```
```powershell
cd frontend
npm.cmd test -- src/tests/billing.test.jsx src/tests/routing.test.jsx src/tests/apiClient.test.js src/tests/validation.test.jsx
npm.cmd run lint
npm.cmd run build
```

The browser check uses installed Chrome (or CHROME_PATH), a temporary profile, disposable MongoDB replica set and its own backend/frontend ports. It never uses the normal application database. Existing development servers are preserved.