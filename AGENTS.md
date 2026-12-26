# FlowPilot development instructions

Apply these rules to current work and future changes in this repository.

## Product and content

- Treat FlowPilot as a production-oriented SaaS product.
- Keep interfaces, metadata, source comments and product documentation independent of task provenance and numbered development phases.
- Maintain accurate README.md, DECISIONS.md and SECURITY.md files. Distinguish working functionality, planned capabilities and known limitations.
- Use English only. Keep user-facing copy concise and purposeful.
- Avoid promotional filler, repeated headings, unnecessary descriptions, badges, cards, tooltips and decorative elements.
- Never show fake statistics, placeholder functionality or internal technical details to normal users.

## Frontend

- Preserve consistent typography, spacing, colors, components, navigation, forms and tables.
- Maintain accessibility, visible focus, mobile responsiveness and loading/empty/success/error states.
- Use React Hook Form and Zod when implementing forms, with field-level errors and business-specific validation.
- Validate required fields, formats, lengths and conditional rules without arbitrary restrictions.
- Disable submission while pending, prevent duplicate submissions and preserve input on failure.
- Keep modules reusable without unnecessary abstractions.
- Do not hardcode business data or introduce placeholder behavior.

## Backend and data

- Validate request bodies, route parameters and queries.
- Enforce authorization, resource ownership, subscription limits and database constraints on the server as each feature is implemented.
- Never trust permissions or business capabilities supplied by clients.
- Handle duplicate records and enforce relevant database unique indexes.
- Use consistent API envelopes and sanitized errors; never expose secrets.
- Maintain logs.info and logs.error for meaningful operations and failures, using existing centralized logging where appropriate.
- Preserve existing request and response payloads unless a change is necessary.
- Keep endpoints conventional and domain logic in its owning service.
- Domain services must remain independent. Coordinate cross-service flows through api_gateway; gateway, mail-service and s3-service integrations are exceptions. Keep operations requiring tight same-service transactions in their owning service.
- Apply durable idempotency to create, payment and webhook operations where retries can duplicate records or charges. Scope unique keys to the owning tenant/hotel, return the original response for matching retries and HTTP 409 for conflicting reuse.
- Registration and login are exceptions to request-key idempotency: registration uses the unique email index, no automatic registration/login retries are allowed, and frontend forms must disable repeated submission while pending. Keep only User and RefreshSession authentication models unless another model has a clear business requirement and explicit approval.
- Ask before creating an entity or adding an entity column. Keep mirror entities consistent. Do not store entity-column data as JSON.
- Create the owning entity before any corresponding database table.
- Keep monetary values in paisa in storage, requests and responses.
- Display entity identifiers use three letters and ten digits without separators.
- New protected gateway APIs require permissions, appropriate default-role grants and idempotent permission backfills when applicable.
- Document and configure any WhatsApp template and its trigger in WHATSAPP_COMMUNICATION_TEMPLATES.md before introducing sending code.

## Verification and changes

- Preserve working architecture and functionality. Do not implement future features merely to fill reserved folders.
- Do not use Prettier or reformat unrelated code.
- Run relevant tests, lint checks and builds after changes. Use existing JavaScript tests; do not create or edit .spec.ts files.
- Keep frontend and backend independent; do not add a root npm workspace or root package.json.
- Read docs/DEPLOYMENT_MIGRATIONS.md before migration or deployment-script changes if those files are introduced. Follow its ownership, manifest, immutability and administrative CLI requirements.
- Build and validate locally. Deploy, upload or push only when explicitly requested.
