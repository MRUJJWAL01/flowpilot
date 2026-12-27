# Delivery readiness

Local core functionality is implemented and verified. Genuine AI generation, the selected Razorpay merchant setup and hosted deployment remain unverified. Console password recovery is supported for local demonstrations; production email is a separate limitation. Current evidence and the requirement matrix are in [PERFORMANCE_VERIFICATION.md](PERFORMANCE_VERIFICATION.md), with earlier core evidence in FINAL_VERIFICATION.md.

| Requirement | Status | Evidence or limitation |
| --- | --- | --- |
| Registration/login, hashing, refresh rotation/revocation, logout | COMPLETE locally | Database and HTTP regressions; browser session flows |
| Forgot/reset password | COMPLETE for development console transport | Expiring, atomic single-use tokens; explicitly enable console links for a private demo |
| User/Admin roles and account disabling | COMPLETE locally | Live server role/status checks and revoked sessions |
| Free/Pro/Business mock billing | COMPLETE locally | Real mock checkout in the UI; transactional state and durable receipts; no money collected |
| Razorpay Test Mode billing | MANUAL VERIFICATION REQUIRED | Implementation and controlled tests pass; configured test key request currently returns HTTP 401; both plan IDs are absent |
| Subscription limits/downgrades | COMPLETE locally | Free/Pro/Business limits, current-plan dispatch checks, forty-to-one downgrade pauses 39 and retains history |
| Website management and safe public validation | COMPLETE locally | Owned CRUD, frequency settings, status/archive, DNS pinning and redirects |
| Audit checks/scoring/reports | COMPLETE locally | Actual bounded HTML checks and versioned saved scores; independent typed PageSpeed/CrUX results preserve historical scoring |
| PageSpeed and Core Web Vitals | IMPLEMENTED; live quota verification required | Mobile/desktop, scoped p75, honest missing-data states, cache, bounded retries and private leases; current evidence in PERFORMANCE_VERIFICATION.md |
| Background execution | COMPLETE locally | Atomic claims, leases, retries, priority, duplicate protection; isolated per-job failures |
| Parser resource controls | IMPLEMENTED; upstream dependency risk remains | Disposable workers with deadline/abort and V8 limits; 9 production parser dependency findings are not patched |
| AI integration/eligibility/storage | COMPLETE with controlled provider | Free-only routing, grounded structured validation, persisted independent AI lifecycle |
| Genuine saved AI recommendations | MANUAL VERIFICATION REQUIRED | Current diagnostic returns HTTP 429; actual public-site outcomes are recorded separately |
| Required frontend screens | COMPLETE locally | Authentication, billing, Websites/Add/Edit/Details/history/AI and admin; real data, pending/error states |
| Password recovery demonstration | COMPLETE locally | Existing console provider, single-use/expired reset and session revocation tests; README reproduction steps |
| Severity and comparison | COMPLETE with controlled report fixtures | Saved issue priority/filter, matching-method score comparison and existing chart; live populated multi-run performance still needs quota/time |
| Dedicated hosted demo and recording | MANUAL VERIFICATION REQUIRED | Separate regular development account verified and delivered privately; Free plan retained. Hosted target, verified paid checkout and recording still unavailable; private delivery checklist and three-minute outline ready |
| Git history | PRESERVED | No staging/commit/push authorized; actual change grouping suggestions only |
| CI | COMPLETE configuration; remote verification required | GitHub Actions runs install/lint/tests/build on push and pull request; no push performed |
| Application database connectivity | MANUAL VERIFICATION REQUIRED | Configured Atlas lookup fails with querySrv ECONNREFUSED; isolated replica sets pass |
| Hosting and production-origin cookies | MANUAL VERIFICATION REQUIRED | Vercel/Render files prepared; no deployed URL or cross-origin success claimed |
| Demo accounts/recording | MANUAL VERIFICATION REQUIRED | Dedicated demo:seed command and HANDOFF.md; no public credentials or recording created |

The current regression and live provider results are in PERFORMANCE_VERIFICATION.md. Frontend: 134 tests across 17 files, lint and production build pass. Final backend: 339 tests across 32 files pass, including auth/admin, billing, website, scheduler, AI and performance checks. A local Postman controlled-provider run passes six saved-report assertions with remote reporting disabled. Earlier core/session/billing evidence is preserved in FINAL_VERIFICATION.md.

## Manual next actions

1. Fix the Atlas DNS resolver using DEPLOYMENT.md and verify normal readiness with the selected development database.
2. Configure an optional PageSpeed API key for regular Google analysis and a Chrome UX Report API key only when direct field-data fallback is needed. Verify actual device results under the project quota; missing traffic remains insufficient data.
3. Resolve OpenRouter free-provider availability or quota and obtain a genuine saved analysis through the existing retry action. Keep zero-price and privacy routing restrictions.
4. If using Razorpay, supply a working matching Test Mode key pair and distinct monthly INR Pro/Business plan IDs, run billing:plans and configure the matching secret and signed HTTPS webhook. The current webhook secret is present locally; Dashboard equality/delivery is unverified. Mock billing remains functional without these settings.
5. Deploy only when authorized. Verify actual HTTPS frontend/backend origins, cookies, CORS, refresh/logout and worker persistence. A sleeping/free/serverless HTTP process cannot guarantee continuous cron execution.
6. Create a dedicated demo account, verify its login, record the actual workflow and share credentials privately. Review changes/secrets before authorized commits/push and verify the resulting remote CI run.

No deployment, repository visibility change, external message, staging, commit or push was performed. Repository remote remains https://github.com/MRUJJWAL01/flowpilot.git; visibility is unverified. Frontend/backend live URLs, remote CI run URL and recording link remain unavailable.

Suggested commit message: feat: add background PageSpeed and Core Web Vitals reports.
