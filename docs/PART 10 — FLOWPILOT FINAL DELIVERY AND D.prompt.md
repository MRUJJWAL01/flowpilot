PART 10 — FLOWPILOT FINAL DELIVERY AND DEPLOYMENT

Continue the existing FlowPilot MERN application
located at C:/lobby/flowpilot.

Parts 01–09 implement the required application
features.

GitHub repository:
https://github.com/MRUJJWAL01/flowpilot.git

Current branch:
master

Complete production readiness, regression testing,
deployment configuration, CI and submission
documentation.

Do not rebuild the application.

1. FINAL REQUIREMENTS REVIEW

Inspect the actual implementation against the
Edgelink Technology technical assessment.

Verify:

- Email/password registration and login.
- Secure password hashing.
- Access and refresh token rotation.
- Session revocation and logout.
- Forgot-password workflow.
- User and Admin roles.
- Admin account disabling.
- Free, Pro and Business subscriptions.
- Test or mock checkout.
- Billing event synchronization.
- Webhook authenticity verification.
- Server-side subscription enforcement.
- Downgrade reconciliation.
- Real website URL validation.
- Website management.
- Website audit engine.
- Homepage plus up to five internal pages.
- Structured audit reports and scoring.
- Background scheduling.
- Job idempotency and retries.
- AI-generated website recommendations.
- Subscription-based AI access.
- Dashboard and audit history.
- Responsive frontend.

Identify missing mandatory functionality.

Fix implementation gaps and critical bugs before
deployment.

Do not add optional features.

Follow AGENTS.md for any required schema changes.

2. PROJECT CLEANUP

Review the complete project for:

- Unused imports.
- Broken routes.
- Unused dependencies.
- Debugging statements containing sensitive data.
- Placeholder data.
- Dead navigation links.
- Inconsistent environment variables.
- Hardcoded localhost URLs.
- Hardcoded credentials.
- Duplicate implementation.

Remove temporary development artifacts only when
safe and clearly unrelated to user work.

Preserve all meaningful tests and documentation.

3. FINAL ENVIRONMENT CONFIGURATION

Inspect the actual environment configuration
used by the application.

Ensure frontend/.env.example and
backend/.env.example contain every required
environment variable.

Clearly distinguish:

- Mandatory variables.
- Optional variables.
- Local development values.
- Production values.
- External API credentials.

Verify:

- MongoDB connection.
- JWT access and refresh secrets.
- Frontend and backend URLs.
- CORS configuration.
- Billing provider configuration.
- AI provider and model configuration.
- Scheduler configuration.
- Email provider configuration.

Never print actual secrets.

Generate a concise setup checklist for the user.

Never commit actual .env files.

4. PRODUCTION AUTHENTICATION AND SECURITY

Verify the deployed frontend can communicate
with the deployed backend.

Review:

- Production CORS allowlist.
- Cookie security attributes.
- Cross-origin credential behavior.
- HTTPS configuration.
- Token expiration and rotation.
- CSRF protection where required.
- Protected routes and authorization.
- Admin-only access.
- Request validation.
- Authentication rate limiting.
- Webhook verification.
- SSRF protection.
- Error responses without internal stack traces.

If frontend and backend are deployed on different
origins, verify authentication in a real browser.

Use a supported same-origin proxy or an
appropriately secured cross-origin configuration
if required by the existing authentication design.

Do not weaken authentication to fix deployment.

5. FRONTEND DEPLOYMENT CONFIGURATION

Prepare the React/Vite frontend for Vercel.

Configure:

- Correct frontend root directory.
- Dependency installation command.
- Production build command.
- Build output directory.
- Required frontend environment variables.
- SPA route fallback for browser refresh
  and direct protected route navigation.

Create or update vercel.json only if necessary.

Verify:

- Login page.
- Registration.
- Protected routes.
- Dashboard.
- Websites.
- Billing.
- Audit reports.
- Admin panel.

Do not expose backend secrets through VITE_
environment variables.

6. BACKEND DEPLOYMENT CONFIGURATION

Prepare the Express backend for a hosting platform
that supports persistent background processes.

Prefer Render or another currently available
free hosting option suitable for the existing
architecture.

Verify the provider's current free-tier
availability and requirements.

Do not purchase paid hosting.

Configure:

- Backend root directory.
- Installation command.
- Production start command.
- Supported Node.js version.
- Environment variables.
- MongoDB connectivity.
- Health check endpoint.
- Graceful shutdown.
- Scheduler startup.
- Background worker startup.

Ensure background jobs are not duplicated by
application initialization.

A serverless HTTP function alone is not sufficient
for continuous node-cron scheduling.

If the selected free hosting service sleeps,
explicitly document how this affects scheduled
audits and demonstrations.

Do not claim continuous 24/7 scheduling when
the hosting configuration cannot guarantee it.

Create deployment configuration files where
appropriate.

Perform actual deployment only when authenticated
hosting access and user authorization are available.

Otherwise provide exact manual deployment steps.

7. GITHUB ACTIONS CI

Create a GitHub Actions workflow:

.github/workflows/ci.yml

Run CI on pushes and pull requests.

Use the project's supported Node.js version.

Include:

- Backend dependency installation.
- Backend lint checks.
- Backend tests.
- Frontend dependency installation.
- Frontend lint checks.
- Frontend tests.
- Frontend production build.

Use npm ci when valid lockfiles are available.

Use an isolated test database or MongoDB service
consistent with the application's requirements.

Use a mock billing provider and mock AI provider
responses for automated tests.

Do not require paid API credentials in CI.

Use temporary test secrets or GitHub Secrets
where appropriate.

Fail the workflow when mandatory checks fail.

Do not suppress genuine errors.

8. DEMO ACCOUNT AND TEST DATA

Create or complete an idempotent demo seed script.

Provide dedicated demo accounts for:

- Regular user.
- Administrator, if useful for evaluation.

Read demo credentials from environment variables
or have the user provide them securely.

Never reuse a personal or production password.

Never overwrite an existing user's account without
explicit permission.

Prepare a test subscription flow.

Use real, publicly accessible websites for
demonstration and audit verification.

Do not create fake audit reports.

Do not commit demo passwords to a public repository.

Provide evaluator credentials privately in the
submission handoff.

9. FINAL END-TO-END VERIFICATION

Verify the production-ready application flow:

1. Create a fresh account.
2. Log in.
3. Select a paid test subscription.
4. Complete mock or real test checkout.
5. Register a real website.
6. Observe queued background audit execution.
7. Open the completed audit report.
8. Verify category scores and real issues.
9. Verify AI suggestions.
10. Check audit run history.
11. Verify plan downgrade behavior.
12. Verify server-side schedule restrictions.
13. Verify admin user management.
14. Verify disabled-account authorization.
15. Verify logout and session revocation.

Test at least two real websites.

Where credentials and network access permit,
perform real OpenRouter AI verification.

Run all applicable:

- Backend lint and tests.
- Frontend lint and tests.
- Frontend production build.
- Deployment smoke tests.

Fix critical failures.

Report actual test outcomes.

Do not claim deployed or end-to-end verified
functionality without performing the checks.

10. COMPLETE README.MD

The README must allow an evaluator to understand
and run the application in under 10 minutes,
assuming prerequisites are available.

Include:

- FlowPilot project overview.
- Features.
- Technology stack.
- Architecture overview.
- Prerequisites.
- Installation commands.
- Environment configuration.
- MongoDB setup.
- Backend startup.
- Frontend startup.
- AI setup.
- Test billing instructions.
- Scheduler and worker startup.
- Demo seed instructions.
- Test commands.
- Deployment instructions.
- Live application URLs, when verified.
- Known limitations.

Ensure documented commands match actual scripts
in package.json.

11. COMPLETE DECISIONS.MD

This is especially important for the assessment.

Document:

- What was implemented.
- What was skipped and why.
- Technology selection.
- Three hardest engineering trade-offs.
- Access and refresh token rotation.
- Session revocation.
- Subscription entitlement design.
- Billing webhook synchronization.
- Downgrade behavior.
- Website validation and SSRF protection.
- Audit scoring methodology.
- Crawl limitations.
- Background scheduler design.
- Job idempotency.
- Retry and crash recovery.
- AI provider selection.
- Mocked services and their trade-offs.
- Free hosting limitations.
- Scaling to 10,000 users.
- Expected first performance bottleneck.

Explain actual implementation decisions.

Do not invent architecture or scaling guarantees.

12. COMPLETE SECURITY.MD

Document implemented security measures and
known gaps.

Cover:

- Password security.
- Authentication.
- Refresh token rotation.
- Session invalidation.
- Role-based authorization.
- Resource ownership.
- Server-side plan limits.
- Webhook verification.
- SSRF prevention.
- Secret management.
- Input validation.
- Rate limiting.
- AI prompt injection considerations.
- AI data privacy.
- Production limitations.

Be honest about known security gaps.

13. FINAL GIT REVIEW

Inspect:

git status
git diff --stat
git diff --check
git log -5 --oneline
git remote -v

Verify no secrets or sensitive data will be
included in the repository.

The assignment requires a public GitHub repository
and meaningful incremental commits.

Do not change repository visibility without
explicit user authorization.

Do not automatically execute git add, git commit
or git push unless explicitly authorized.

Preserve existing user commits.

Do not rewrite history or force-push.

Provide logical suggested commit messages and
safe commands for authorized final submission.

14. SCREEN RECORDING SCRIPT

Prepare a 2–4 minute demonstration outline:

- Introduce FlowPilot.
- Register or log in.
- Select a subscription plan.
- Complete mock or test checkout.
- Add a real website.
- Show background audit execution.
- Open the completed audit report.
- Show AI recommendations.
- Explain one important backend design decision.
- Briefly show the admin panel if time permits.

Use genuine application results.

Do not expose secret credentials while recording.

15. SUBMISSION PACKAGE

Prepare a final submission checklist containing:

- Verified frontend live URL.
- Verified backend live URL.
- Public GitHub repository URL.
- Working test account instructions.
- Test payment instructions.
- README.md.
- DECISIONS.md.
- SECURITY.md.
- GitHub Actions CI status.
- Two real website audit verification results.
- Screen recording link placeholder until available.

Prepare a professional submission email draft.

Recipient:
hr@edgelinktechnology.com

Subject:
Technical Assessment — MERN Stack Developer —
Ujjwal Singh Chouhan

Do not send the email automatically.

16. FINAL COMPLETION REPORT

Provide a clear PASS, FAIL or BLOCKED status
for every mandatory assessment requirement.

Include:

- Application readiness status.
- Backend test results.
- Frontend test results.
- Production build status.
- Actual deployment status.
- CI status.
- Required environment variables.
- Missing credentials.
- Verified live URLs.
- Remaining manual actions.
- Known limitations.
- Git status.
- Final submission checklist.

Prioritize fixing submission-blocking issues.

Stop after completing the assignment verification.

Do not start additional feature development.