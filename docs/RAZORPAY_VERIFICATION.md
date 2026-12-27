# Razorpay implementation and verification

Historical billing-focused verification recorded 2026-12-27; current integrated Website, worker and provider results supersede the old missing-integration statements below. See [FINAL_VERIFICATION.md](FINAL_VERIFICATION.md). Local integration is implemented; genuine Razorpay Test Mode checkout and public webhook delivery remain unverified. No deployment, staging, commit or push was performed.

## Architecture and implementation

FlowPilot remains an independent Express/Mongoose backend and React/React Query frontend. Existing User/RefreshSession authentication, Subscription/BillingEvent persistence, API envelopes, CSRF protection and mock checkout remain in place. MongoDB replica-set transactions were already required by billing.

- Official Razorpay SDK and Checkout support Pro/Business recurring test subscriptions. Free works without payment. BILLING_PROVIDER is authoritative; provider errors never switch to mock.
- Configured monthly plans are read and validated against server INR prices. Startup never creates remote plans. A read-only billing:plans command validates Dashboard configuration.
- Verification uses the stored subscription identifier, constant-time callback signature validation and authoritative payment/invoice association. Only a captured, unrefunded, exact-price current-period payment grants a new paid interval.
- Raw signed webhooks refetch authoritative provider state; duplicate/conflicting event IDs and old deliveries cannot produce duplicate payment receipts or overwrite a newer binding with an uncharged mandate.
- Per-user database leases serialize operations. Durable attempts precede provider writes; uncertain creates recover through command notes without another create. Replacement recovery clears the previous cancelled mandate identifier before creating its successor.
- Supported plan changes take effect at cycle end. Unsupported methods require confirmed cancellation, replacement starting at paid expiry and fresh authorization. Cancellation preserves the already-paid interval. Renewal failures do not create unpaid access.
- Billing UI supports official Checkout, resume/cancel pending checkout, server verification, callback deduplication, billing refresh, provider states and paginated history. Mock checkout remains available.
- Existing entitlement guards remain authoritative. A forty-site Business-to-Free fixture retains all records and pauses 39; real Website lifecycle integration remains unavailable.

## Schema and Stripe compatibility

The user approved additive typed Subscription/BillingEvent fields and indexes in [RAZORPAY_SCHEMA_PLAN.md](RAZORPAY_SCHEMA_PLAN.md). They cover provider identifiers/status, pending plan changes, per-user operation leases and typed retry receipts. Partial unique indexes enforce one unresolved checkout per owner and one confirmed receipt per provider payment. No new model, JSON column, destructive migration or record reset was introduced.

The unused Stripe SDK, active environment validation and example configuration were removed. Historical stripe enum values/records remain readable; a historical active mandate requires review before switching. Ignored local environment credentials were preserved. Switching providers does not cancel external mandates.

## Changed files

- Backend: app.js, config/env.js and logger.js, constants/billing.js, billing controller/routes/validator, Subscription.js, BillingEvent.js, billing/subscription services and auditQueue.service.js.
- New backend modules: providers/payment/razorpay.provider.js; services/billing/razorpayCommand.service.js, razorpayBilling.service.js and websiteEntitlements.service.js; scripts/validateBillingPlans.js.
- Configuration: backend/.env.example and backend package/lock files. No root package/workspace or frontend payment secrets were added.
- Frontend: billing.api.js and BillingPage.jsx; new BillingHistory.jsx and razorpayCheckout.js. Existing unrelated audit API formatting and environment-diagnostic changes were preserved.
- Tests: new backend razorpay.test.js/razorpayProvider.test.js and frontend razorpay.test.jsx/razorpayCheckout.test.js; configuration coverage updated in foundation.test.js.
- Documentation: README.md, DECISIONS.md, SECURITY.md, BILLING.md, DEPLOYMENT.md, DELIVERY.md, FILES.md, VERIFICATION.md and openapi.yaml; new Razorpay setup/schema/verification documents.

## API and configuration

Full request/response contracts are in [RAZORPAY.md](RAZORPAY.md) and [openapi.yaml](openapi.yaml). Existing /api/v1/billing plans/subscription/checkout/cancel routes remain. Added protected routes: POST /change-plan, POST /verify, POST /reconcile, GET /checkout/:checkoutId and GET /history. POST /webhooks/razorpay verifies raw-body signatures. Existing checkout outcome simulation remains mock-only. Protected mutations require authentication, CSRF and Idempotency-Key; ownership and strict input validation apply server-side.

Required for Razorpay mode: BILLING_PROVIDER=razorpay, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, RAZORPAY_PRO_PLAN_ID and RAZORPAY_BUSINESS_PLAN_ID. RAZORPAY_SUBSCRIPTION_TOTAL_COUNT defaults to 12; RAZORPAY_CURRENCY is INR. Existing MOCK_PRO_PRICE_PAISA/MOCK_BUSINESS_PRICE_PAISA remain trusted prices for both test providers. Live keys are rejected. Mock mode requires no Razorpay credentials.

## Verification evidence

| Check | Actual result |
| --- | --- |
| Full backend regression before final recovery correction | PASS: 256 tests across 26 files; zero failures/skips |
| Final focused Razorpay HTTP/database and installed-SDK transport checks | PASS: 22 tests across two files, including accepted replacement-timeout recovery |
| Frontend regression | PASS: 117 tests across 14 files |
| Backend/frontend lint | PASS; backend lint repeated after the final correction |
| Frontend production build | PASS; entry 338.01 kB / 105.96 kB gzip |
| Actual Chrome mock billing flow | PASS: 18 checks against disposable MongoDB and the local backend, including reload, plan changes, cancellation and 320-1440 pixel widths |
| API reference review | 34 paths; all 370 component references resolve; operation IDs are unique |
| Configuration consistency | Both application package/lock dependency and engine definitions match; no root npm files |
| Secret review | 295 tracked/untracked source/config/document files checked against configured private values; no matches |
| Whitespace review | git diff --check passed |
| Actual Razorpay read-only probe | HTTP 401 / RAZORPAY_AUTH_FAILED; zero provider writes |
| Genuine Checkout/public webhook delivery | NOT RUN; credentials rejected and webhook secret/plan IDs missing |

Browser artifacts: C:/Users/Dell/AppData/Local/Temp/flowpilot-frontend-qa-CEV6Wv. Tests use controlled provider responses and disposable databases; these results do not establish actual Razorpay Checkout success. Existing authentication, admin, scheduler, audit and AI regressions passed in the full suites. Earlier administrator Chrome evidence remains documented separately in VERIFICATION.md.

## Manual verification and limitations

Follow the numbered [README setup](../README.md#razorpay-test-mode) and [Dashboard/test guide](RAZORPAY.md#test-setup): supply valid test credentials, create matching monthly plans, run billing:plans, configure a signed HTTPS webhook, then exercise Pro/Business payment, failure, dismissal, renewal, cancellation and both plan-change directions. Use official current test payment instructions linked there. No real card or live key is needed.

The configured application MongoDB was unreachable during the normal configuration probe; disposable test databases passed independently. Earlier DNS-override diagnostics are recorded in VERIFICATION.md. The existing Website/safe transport/lifecycle implementation remains absent, so genuine website reconciliation/audit execution is blocked. Continuous audit/AI jobs require a persistent backend process. No hosted deployment or remote CI run was performed.

Offers, taxes, add-ons and prorated amounts are unsupported. Ambiguous provider operations fail closed and may need administrator reconciliation; provider-note lookup is bounded to 500 recent subscriptions. Existing backend dependency audit findings remain documented in SECURITY.md (11 advisories); no unrelated force upgrade was applied.

Git: all work remains local and uncommitted; existing user edits were preserved. Suggested commit message: feat: replace reserved Stripe billing with Razorpay test subscriptions.
