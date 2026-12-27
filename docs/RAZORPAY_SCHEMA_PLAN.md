# Razorpay billing schema proposal

Status: approved by the user on 2026-12-27. No new model is proposed.

Reuse Subscription and BillingEvent. Preserve all existing fields and mock records. Use typed scalar fields only; no JSON/Mixed columns.

## Subscription

Extend billingProvider to accept razorpay (retain mock and historical stripe compatibility). Add providerPlanId, providerStatus, providerPaymentId, lastPaymentStatus, lastSyncedAt, nextBillingAt, pendingPlan, pendingChangeAt, private operationToken, operationExpiresAt and operationEventId. Existing currentPeriodStart/currentPeriodEnd remain the confirmed paid entitlement period. Provider cancellation does not erase previously paid access.

Add a partial unique provider/subscription identifier index for nonempty providerSubscriptionId values. The existing unique userId index remains.

## BillingEvent

Extend provider/event/processing enums for Razorpay commands, payment receipts and webhooks. Pending operations may omit processedAt until completed. Add providerSubscriptionId, providerPlanId, providerPaymentId, providerStatus, providerEventName, externalAttemptedAt and typed response receipt fields: resultBillingProvider, resultProviderSubscriptionId, resultProviderStatus, resultCancelAtPeriodEnd, resultPendingPlan and resultPendingChangeAt.

Use existing payloadHash and provider/providerEventId uniqueness for retry-key conflicts and webhook deduplication. Add partial uniqueness for one unresolved Razorpay checkout per user, one confirmed payment receipt per provider payment ID, and an index for provider subscription lookup. No raw webhook payload, signature or provider secret is stored.

## Behavior and recovery

Reserve commands durably before remote calls. Serialize provider mutations per owner with conditional leases; never perform remote calls inside MongoDB transactions. Ambiguous creation is reconciled by provider notes containing the local command identifier; it is never blindly created again. Conflicting checkout requests reuse a compatible pending checkout or return 409. Responses replay typed receipts for matching request keys.

Verified payment/invoice association and provider state determine entitlement. Webhooks refetch authoritative state rather than applying payload order. Database changes and event receipts use the already-approved replica-set transaction requirement. Existing Website integration is still missing; reuse the current downgrade reconciliation helper when available and report that limitation.

No environment secrets, account data or existing database records are overwritten. All schema changes are additive; no new model or automatic remote subscription migration.
