# Website persistence proposal

Status: Website model, fields and indexes approved by the user on 2026-12-27. Website was absent from the inspected checkout.

Create backend/src/models/Website.js with typed fields:

- userId: required User ObjectId ownership reference.
- name: required trimmed name, maximum 100 characters.
- originalUrl and url: submitted and normalized HTTP(S) URL, maximum 4096 characters.
- status: ACTIVE, PAUSED or DELETED; deletion preserves history.
- auditIntervalMinutes: positive integer, checked against the current plan.
- lastAuditAt: optional successful completion date.
- nextAuditAt: optional UTC due date.
- validatedAt: successful public HTTP validation date.
- createKey: private client idempotency key, maximum 128 characters.
- createPayloadHash: private normalized create-payload digest.
- createdAt and updatedAt: timestamps.

Indexes: unique owner/url for nondeleted records; unique owner/createKey for documents with a string key; status/nextAuditAt due discovery; owner/status/createdAt/id for limits/listing.

Create returns a durable 202 receipt with websiteId and accepted=true. Matching retries replay this constant receipt even after edits/archive; conflicting payload reuse returns 409. Initial audits are discovered asynchronously using nextAuditAt. No response JSON blob is stored.

Capacity/lifecycle writes use the approved MongoDB replica-set transactions. A conditional write to existing active User.updatedAt serializes website writes per owner without adding user fields or changing authVersion. Transactions recheck current account, subscription and capacity. Network validation occurs before the transaction.

No other model or field is proposed. Existing AuditRun typed checks/issues and four-category historical scores remain compatible. No JSON/Mixed data or raw HTML is stored.
