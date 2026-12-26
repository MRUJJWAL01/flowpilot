# FlowPilot source inventory

Authentication changes retain the independent Express and React applications. The repository had no initial Git history; this inventory describes the affected source files rather than a commit diff.

## Added authentication files

| Area | Files |
| --- | --- |
| Configuration | backend/src/config/auth.js, backend/src/config/authIndexes.js |
| Constants | backend/src/constants/accountStatus.js, backend/src/constants/authErrors.js |
| Models | backend/src/models/User.js, backend/src/models/RefreshSession.js |
| Controllers | backend/src/controllers/auth.controller.js, backend/src/controllers/user.controller.js, backend/src/controllers/admin.controller.js |
| Middleware | backend/src/middleware/auth.middleware.js, backend/src/middleware/authorize.middleware.js, backend/src/middleware/authRateLimit.middleware.js, backend/src/middleware/csrf.middleware.js |
| Routes | backend/src/routes/auth.routes.js, backend/src/routes/user.routes.js, backend/src/routes/admin.routes.js |
| Authentication services | backend/src/services/auth/auth.service.js, backend/src/services/auth/password.service.js, backend/src/services/auth/token.service.js, backend/src/services/auth/session.service.js, backend/src/services/auth/recovery.service.js |
| User and administrator services | backend/src/services/users/user.service.js, backend/src/services/admin/admin.service.js |
| Email provider | backend/src/providers/email/email.provider.js, backend/src/providers/email/consoleEmail.provider.js |
| Utilities | backend/src/utils/crypto.js, backend/src/utils/cookie.js |
| Validators | backend/src/validators/auth.validator.js, backend/src/validators/user.validator.js, backend/src/validators/admin.validator.js |
| Administrator CLI | backend/scripts/createAdmin.js |
| Test database lifecycle | backend/tests/globalSetup.js, backend/tests/helpers/database.js, backend/tests/helpers/auth.js |
| Authentication tests | backend/tests/auth.test.js, backend/tests/authHttp.test.js, backend/tests/passwordHash.test.js, backend/tests/token.test.js, backend/tests/session.test.js, backend/tests/authorization.test.js, backend/tests/password.test.js, backend/tests/admin.test.js, backend/tests/authSecurity.test.js, backend/tests/entrypoints.test.js |
| Documentation | docs/AUTHENTICATION.md |

Only User and RefreshSession models exist. Reset credentials are typed nested fields on User; no separate request ledger, arbitrary JSON/Mixed field or additional authentication model was introduced.

## Updated files

- backend/src/config/env.js: validated signing secrets, token durations, cookie/email/admin configuration and rate-limit settings.
- backend/src/config/logger.js: credential/hash redaction and safe operational logging.
- backend/src/app.js: sensitive-route no-store policy and explicit authentication CORS headers.
- backend/src/routes/index.js: authentication, user and administrator routers.
- backend/server.js: additive required index creation before listening.
- backend/src/middleware/validate.middleware.js: actionable schema messages with field paths; unexpected fields do not expose submitted values.
- backend/.env.example: authentication settings without real secrets.
- backend/package.json and backend/package-lock.json: administrator command and mongodb-memory-server development dependency.
- backend/vitest.config.js: isolated MongoDB setup, test-only configuration and controlled suite execution.
- backend/tests/foundation.test.js and backend/tests/error.test.js: compatibility with required signing configuration while preserving existing checks.
- AGENTS.md: persistent product conventions and the explicit registration/login retry exception.
- README.md, DECISIONS.md, SECURITY.md, docs/openapi.yaml, docs/VERIFICATION.md and this inventory: implemented behavior, setup, contracts, verification and limitations.

Redundant .gitkeep files were removed from populated backend model, validator, authentication-service, email-provider and script directories.

## Preserved application scope

The frontend retains the existing real connectivity screen and its loading/error/retry states. No authentication pages or business screens were added. Its query client already disables mutation retries; account forms must use pending submission states when implemented.

Health/readiness, plan constants, independent manifests/lockfiles and reserved future-domain folders remain. No root npm workspace, TypeScript migration, Redis, payment processing, crawler, scheduler or AI integration was added.

Generated dist, dependencies, binary caches, logs, test databases, local environment files and Git metadata are excluded from source tracking. No deployment, upload, remote change, commit or push was performed.
