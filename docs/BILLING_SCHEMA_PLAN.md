# Billing persistence proposal

Status: approved by the user on 2026-12-26, including the replica-set requirement.

Core scope: local mock checkout, three plans, upgrades/downgrades, immediate cancellation, entitlement checks and the existing dashboard/navigation. No real charges, Stripe integration, website module, recurring-payment worker or external webhook receiver is included.

## Subscription

New Mongoose model in backend/src/models/Subscription.js:
- userId: ObjectId, unique, references User.
- plan: FREE / PRO / BUSINESS.
- status: ACTIVE / PENDING / PAST_DUE / CANCELLED.
- billingProvider: mock.
- providerCustomerId, providerSubscriptionId: optional strings; reserved provider identifiers, never card details.
- currentPeriodStart, currentPeriodEnd, cancelledAt: optional dates.
- cancelAtPeriodEnd: boolean, false for immediate mock cancellation.
- revision: nonnegative integer for stale-checkout protection.
- createdAt, updatedAt: dates.

One unique userId index prevents conflicting subscription records. Missing records have Free entitlements without changing authentication models.

## BillingEvent

New Mongoose model in backend/src/models/BillingEvent.js. This also stores durable command receipts so no third billing collection is required:
- provider, providerEventId: strings, unique compound index.
- userId: ObjectId; eventType: CHECKOUT_CREATED / CHECKOUT_COMPLETED / SUBSCRIPTION_CANCELLED.
- payloadHash: string; processingStatus: PROCESSED.
- receivedAt, processedAt, createdAt, updatedAt: dates; retryCount: integer; errorMessage: optional sanitized string.
- plan: FREE / PRO / BUSINESS; amountPaisa: nonnegative integer; currency: INR.
- checkoutId: optional ObjectId reference; expectedRevision: integer; expiresAt: optional date.
- checkoutOutcome: optional SUCCEEDED / FAILED / CANCELLED.
- resultPlan, resultStatus, resultRevision, resultCurrentPeriodStart, resultCurrentPeriodEnd, resultCancelledAt: typed receipt fields.

All fields are typed; no JSON/Mixed payloads, card data or secrets. Idempotency identifiers are scoped to user and command. Matching retries replay their receipt; conflicting payloads return 409. Receipts remain durable and are not TTL-deleted.

## Atomicity and lifecycle

Subscription changes and receipts commit in a MongoDB transaction. Billing writes therefore require a replica set (local single-node replica set or Atlas). Authentication and Free reads continue on standalone MongoDB; unsupported billing writes return an actionable 503. Checkout completion checks ownership, expiry, outcome uniqueness and the saved subscription revision inside the transaction. Concurrent stale checkouts cannot overwrite a newer subscription.

Paid mock access lasts one calendar month without automatic renewal; expired or non-active paid records resolve to Free. Successful plan changes start a new mock period. Cancellation returns to Free immediately and preserves records. Failed/cancelled checkout leaves existing access unchanged.

No User or RefreshSession fields change. Additional persistence will require a separate business requirement and approval.
