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

Authentication uses only User and RefreshSession models; billing adds the separately approved Subscription and BillingEvent. Reset credentials are typed nested fields on User; no separate request ledger, arbitrary JSON/Mixed field or additional authentication model was introduced.

## Updated files

- backend/src/config/env.js: validated signing secrets, token durations, cookie/email/admin configuration and rate-limit settings.
- backend/src/config/logger.js: credential/hash redaction and safe operational logging.
- backend/src/app.js: sensitive-route no-store policy and explicit authentication CORS headers.
- backend/src/routes/index.js: authentication, user and administrator routers.
- backend/server.js: additive required index creation before listening.
- backend/src/middleware/validate.middleware.js: actionable schema messages with field paths; unexpected fields do not expose submitted values.
- backend/.env and backend/.env.production: ignored local and production configuration. Example files were removed; hosting values are configured separately.
- backend/package.json and backend/package-lock.json: administrator command and mongodb-memory-server development dependency.
- backend/vitest.config.js: isolated MongoDB setup, test-only configuration and controlled suite execution.
- backend/tests/foundation.test.js and backend/tests/error.test.js: compatibility with required signing configuration while preserving existing checks.
- AGENTS.md: persistent product conventions and the explicit registration/login retry exception.
- README.md, DECISIONS.md, SECURITY.md, docs/openapi.yaml, docs/VERIFICATION.md and this inventory: implemented behavior, setup, contracts, verification and limitations.

Redundant .gitkeep files were removed from populated backend model, validator, authentication-service, email-provider and script directories.

## Preserved application scope

The frontend now includes authentication, a real account dashboard and account settings. Pending form states prevent duplicate submissions, and authentication requests are not automatically retried. Billing is implemented separately; website, audit and administrative business screens remain outside scope.

Health/readiness, plan constants, independent manifests/lockfiles and reserved future-domain folders remain. No root npm workspace, TypeScript migration, Redis, real payment processing, crawler, scheduler or AI integration was added.

Generated dist, dependencies, binary caches, logs, test databases, local environment files and Git metadata are excluded from source tracking. No deployment, upload, remote change, commit or push was performed.

## Frontend application files

Added:

| Area | Files |
| --- | --- |
| API transport | frontend/src/api/authClient.js, frontend/src/api/apiErrors.js |
| Session ownership | frontend/src/services/tokenStore.js, frontend/src/services/authSession.service.js, frontend/src/services/resetToken.js |
| Context and hooks | frontend/src/context/AuthContext.jsx, frontend/src/context/authContext.js, frontend/src/hooks/useAuth.js, frontend/src/hooks/useFormAction.js, frontend/src/hooks/useCooldown.js |
| Constants | frontend/src/constants/auth.js, frontend/src/constants/roles.js, frontend/src/constants/routes.js |
| Form utilities | frontend/src/utils/validation.js, frontend/src/utils/safeRedirect.js, frontend/src/utils/formatters.js |
| Shared UI | frontend/src/components/ui/Input.jsx, PasswordInput.jsx, Label.jsx, FormField.jsx, Alert.jsx, Avatar.jsx, Modal.jsx, Dropdown.jsx |
| Shared behavior | frontend/src/components/common/BrandLogo.jsx, LoadingScreen.jsx, SessionState.jsx, FormInput.jsx, FormError.jsx, AuthNotices.jsx, ConfirmDialog.jsx |
| Layout | frontend/src/components/layout/AuthLayout.jsx, Sidebar.jsx, Header.jsx, Navigation.jsx, MobileNavigation.jsx, UserMenu.jsx, navigation.js |
| Guards | frontend/src/routes/ProtectedRoute.jsx, PublicOnlyRoute.jsx, RoleRoute.jsx, RootRoute.jsx |
| Authentication | frontend/src/features/auth/auth.api.js, auth.schemas.js; components/LoginForm.jsx, RegisterForm.jsx, ForgotPasswordForm.jsx, ResetPasswordForm.jsx; pages/LoginPage.jsx, RegisterPage.jsx, ForgotPasswordPage.jsx, ResetPasswordPage.jsx |
| Dashboard | frontend/src/features/dashboard/pages/DashboardPage.jsx |
| Settings | frontend/src/features/settings/settings.api.js, settings.schemas.js; components/ProfileForm.jsx, ChangePasswordForm.jsx, SessionSettings.jsx; pages/SettingsPage.jsx |
| Error page | frontend/src/pages/ForbiddenPage.jsx |
| Unit/interaction tests | frontend/src/tests/setup.js, helpers.jsx, validation.test.jsx, routing.test.jsx, authSession.test.js, apiClient.test.js, authForms.test.jsx, settings.test.jsx, restoration.test.jsx |
| Real browser verification | backend/scripts/verifyFrontend.js, backend/scripts/qa/browserClient.js |
| Documentation | docs/FRONTEND.md |

Within each grouped row, filenames without a repeated directory retain the row's preceding directory.

Updated frontend files:

- src/api/apiClient.js: bearer handling, one eligible expiration replay, normalized errors and generation checks.
- src/components/ui/Button.jsx, Card.jsx and LoadingSpinner.jsx: shared design tokens and consistent control behavior.
- src/components/layout/AppLayout.jsx: desktop/mobile account layout.
- src/routes/AppRoutes.jsx and src/pages/NotFoundPage.jsx: implemented routes and appropriate recovery navigation.
- src/providers/AppProviders.jsx and queryClient.js: authentication subscription, private-cache cleanup and retry policy.
- src/config/env.js, src/index.css, vite.config.js and public/favicon.svg: proxy configuration, design tokens, original brand icon, testing and build chunks.
- package.json/package-lock.json: frontend test script and development-only test dependencies.
- README.md: frontend setup and architecture links.

Removed the old diagnostic HomePage.jsx and redundant .gitkeep files from populated frontend auth/dashboard/context/hooks/constants directories. Reusable pre-existing utilities remain available, but no connectivity diagnostic widget appears on normal application pages.

Root README.md, DECISIONS.md, SECURITY.md, docs/AUTHENTICATION.md, docs/VERIFICATION.md and this inventory now describe the implemented frontend. Backend HTTP contracts and persistence schemas remain unchanged; only the isolated browser verification scripts were added to the backend.

## Core billing files

- backend/src/models/Subscription.js and BillingEvent.js: approved typed subscription state and durable command receipts.
- backend/src/config/billingIndexes.js, constants/billing.js, validators/billing.validator.js, controllers/billing.controller.js and routes/billing.routes.js: index lifecycle and protected HTTP contract.
- backend/src/services/billing/: plan configuration projection, entitlement policy, subscription serialization, transactional commands and mock lifecycle synchronization.
- backend/src/providers/payment/mock.provider.js: controlled mock provider interface; no external payment calls.
- frontend/src/features/billing/: API schemas, user-scoped queries, price/interval formatting, plan cards, dashboard summary and protected Billing page.
- backend/tests/billing.test.js and frontend/src/tests/billing.test.jsx: focused persistence, authorization, retry and UI checks.
- backend/scripts/qa/billingChecks.js: focused actual-browser billing flow, selected with verifyFrontend.js --billing-only.
- docs/BILLING.md and BILLING_SCHEMA_PLAN.md: setup/contracts and approved persistence fields.
- Existing app/startup, navigation/routes/dashboard, environment examples, OpenAPI and product/security documents are updated for billing.

## Audit feature files

- backend/src/models/AuditRun.js: approved typed run/report persistence.
- backend/src/constants/audit.js and config/auditIndexes.js: policy and additive indexes.
- backend/src/services/audit/: HTML, SEO, accessibility, performance, scoring, reports, crawler, run lifecycle, ownership integration and report reads.
- backend/src/controllers/audit.controller.js and routes/audit.routes.js: authenticated report reads and the queue-only manual trigger.
- backend/scripts/runAudit.js: administrative queue/resume command using the existing website integration module.
- frontend/src/features/audit/audit.api.js and components/AuditPanel.jsx: validated report reads, scores/metrics/issues/history UI.
- backend/tests/audit.test.js, auditRun.test.js, auditHttp.test.js and fixtures/: focused engine/persistence/HTTP tests.
- frontend/src/tests/audit.test.jsx: report rendering, severity filtering and missing/failed states.
- docs/AUDITS.md and AUDIT_SCHEMA_PLAN.md: implementation, approved schema and missing integration boundaries.

## Audit scheduling files

- backend/src/services/audit/schedulePolicy.service.js, auditQueue.service.js: current-plan eligibility, durable receipts, due discovery and reconciliation.
- backend/src/services/audit/auditWorker.service.js, scheduler.service.js, integration.service.js: bounded dispatch, recovery, UTC cron and existing-model integration.
- backend/server.js and src/config/env.js: startup/shutdown and validated job settings.
- frontend/src/features/audit/components/AuditRunControls.jsx: pending-safe manual requests and plan-based availability; AuditPanel adds active polling.
- backend/tests/scheduling.test.js, schedulerLifecycle.test.js and helpers/auditWebsite.js: actual AuditRun MongoDB tests with an in-memory website adapter and isolated timer checks.
- frontend/src/tests/scheduling.test.jsx: duplicate submission, retry-key and eligibility controls.
- docs/SCHEDULING.md: HTTP contract, runtime, lifecycle prerequisites and hosting limits.

## AI, dashboards and delivery

- backend/src/models/auditAI.schema.js: approved typed AI subdocument; AuditRun defines queue/retry-key indexes.
- backend/src/providers/ai/openrouter.provider.js and services/ai/: bounded provider calls, data minimization, grounded output, persistent claims/retries and entitlement checks.
- backend/src/controllers/ai.controller.js and audit routes: protected suggestion reads and queue-only retry.
- backend/src/services/dashboard/summary.service.js, dashboard controller/routes: owner/admin aggregates; administrative listing adds effective-plan filters and safe projections.
- frontend/src/features/ai/, features/admin/, dashboard/dashboard.api.js: safe suggestion presentation, role-protected administration and real summaries.
- frontend/src/features/audit/pages/AuditReportPage.jsx: protected report route; no replacement Website Details module.
- backend/tests/ai*.test.js, dashboard.test.js, demoSeed.test.js and frontend/src/tests/ai.test.jsx, dashboardAdmin.test.jsx: focused provider, persistence, authorization, summary, seed and UI checks.
- backend/scripts/seedDemo.js and scripts/qa/adminChecks.js: explicit dedicated-account seed and isolated real-browser administration verification.
- .github/workflows/ci.yml, .node-version, frontend/vercel.json and render.yaml: local CI/deployment configuration; no remote deployment performed.
- docs/AI.md, AI_SCHEMA_PLAN.md, DASHBOARD.md, DEPLOYMENT.md, DELIVERY.md and HANDOFF.md: contracts, approval, operations and remaining blockers.

Razorpay billing: providers/payment/razorpay.provider.js, services/billing/razorpayBilling.service.js, razorpayCommand.service.js, websiteEntitlements.service.js, scripts/validateBillingPlans.js, frontend billing/razorpayCheckout.js and components/BillingHistory.jsx. Contracts/setup: RAZORPAY.md and RAZORPAY_SCHEMA_PLAN.md. Tests: razorpay.test.js, razorpayProvider.test.js, razorpay.test.jsx and razorpayCheckout.test.js.

- docs/RAZORPAY_VERIFICATION.md: billing implementation, verification evidence and remaining manual checks.


Website integration: backend/src/models/Website.js; backend/src/services/websites/{website.service.js,safeHttp.service.js,auditIntegration.js}; backend/src/controllers/website.controller.js; backend/src/routes/website.routes.js; backend/src/validators/website.validator.js. Frontend features/websites contains validated requests, forms/actions, listing and Details. Focused tests are backend/tests/{websites,safeHttp}.test.js and frontend/src/tests/websites.test.jsx. The real-site Chrome flow is backend/scripts/qa/websiteChecks.js via verifyFrontend.js --websites-only. Contract, schema approval and verification are in docs/{WEBSITES,WEBSITE_SCHEMA_PLAN,CORE_VERIFICATION}.md.

## Audit resource and failure isolation

Current changes and evidence are listed in FINAL_VERIFICATION.md. New runtime files: backend/src/services/audit/htmlAnalysis.service.js and htmlAnalysis.worker.js. Existing crawler/worker APIs and persistence models remain unchanged. Focused coverage is in tests/htmlAnalysis.test.js and scheduling.test.js. Local credential-free requests are saved in postman/collections/smoke.


## Google performance

- backend/src/models/auditPerformance.schema.js and AuditRun.js: approved optional typed fields and indexes.
- backend/src/providers/performance/google.provider.js: fixed Google HTTP transport, DNS checks, request bounds and cooldowns.
- backend/src/services/performance/: normalization, p75 assessment, independent claims, retries, cache and public serialization.
- frontend/src/features/audit/{performance.schema.js,components/PerformanceResults.jsx}: validated lab/field results in the existing report.
- backend/tests/{performanceNormalization,googleProvider,performanceLifecycle}.test.js and frontend/src/tests/performance.test.jsx: controlled measurements and lifecycle regressions.
- backend/scripts/verifyPerformance.js, postman/collections/performance and postman/simulations/google-performance: repeatable local provider-failure and report-contract checks.
- docs/PERFORMANCE_SCHEMA_PLAN.md and PERFORMANCE_VERIFICATION.md: approval, feature matrix, evidence and live-provider gates.


Report comparison: frontend/src/features/audit/auditComparison.js and components/AuditHistoryComparison.jsx load existing owner report reads only when expanded, preserve version/source/strategy/unit compatibility and reuse the existing chart. Tests: frontend/src/tests/auditComparison.test.jsx plus severity ordering in audit.test.jsx. Password-reset verification remains in backend/tests/password.test.js and entrypoints.test.js; no replacement email provider was introduced.
