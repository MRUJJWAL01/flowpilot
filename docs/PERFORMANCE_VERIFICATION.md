# Performance and application verification

Reviewed 2026-12-27 (Asia/Calcutta). The existing application was extended after approval of the typed performance fields and indexes in PERFORMANCE_SCHEMA_PLAN.md. No original PDF was present. Earlier core, authentication, billing and browser evidence is preserved in FINAL_VERIFICATION.md; this report supersedes its statements that Google integration is absent.

## Requirement matrix

COMPLETE refers to the stated local implementation and evidence. It does not imply successful external credentials, hosting or a remote CI run.

| Requirement | Previous status | Final status | Verification evidence |
| --- | --- | --- | --- |
| Existing React/Express/MongoDB architecture | COMPLETE | COMPLETE | Independent packages, existing models/routes/design preserved; no dependency changes |
| Registration/login/password hashing | COMPLETE | COMPLETE locally | Full auth/database regressions; actual two-site browser registration, logout and login |
| Refresh rotation/revocation and disabled accounts | COMPLETE | COMPLETE locally | Atomic session/race/replay regressions retained; earlier 67-check browser session/recovery evidence |
| Forgot/reset password and User/Admin roles | COMPLETE for console delivery | COMPLETE locally | Expiring single-use reset and role/status authorization; production email delivery remains a limitation |
| Free/Pro/Business subscriptions and mock payment | COMPLETE | COMPLETE locally | Existing limits/prices retained; transactional mock provider and real mock checkout UI |
| Razorpay Test Mode | PARTIAL external setup | MANUAL VERIFICATION REQUIRED | Existing signatures, duplicates, callbacks and state synchronization pass controlled regressions; prior actual key probe HTTP 401; both plan IDs remain absent |
| Website CRUD, ownership, URL validation and SSRF | COMPLETE | COMPLETE locally | Existing validation, pinned DNS/redirect transport, ownership/capacity tests; real sites registered through browser |
| Technical/SEO/accessibility/HTTP-HTML analysis | COMPLETE | COMPLETE locally | Existing bounded six-page crawler, robots, sitemap, schema, headings, links, alt/timing/size and parser isolation retained |
| Official mobile/desktop PageSpeed v5 | MISSING | COMPLETE with controlled provider; live availability required | Fixed backend Google transport; four category scores, six optional lab metrics, bounded findings and timestamps; real availability recorded below |
| Core Web Vitals | MISSING | COMPLETE with controlled provider; live data verification required | PSI field data plus optional direct CrUX; device/scope/source/p75, documented thresholds and missing-INP rule; no invented data |
| Structured persisted report/history | PARTIAL for Google data | COMPLETE locally | Approved optional typed AuditRun.performance, independent device saves, safe serializer and additive existing report response; historical scores preserved |
| Health scoring | COMPLETE | COMPLETE | html-v2 weights unchanged; Lighthouse scores separate; unavailable Google values omitted without artificial passes or duplicated penalties |
| Persistent scheduling/priority/leases | COMPLETE | COMPLETE locally | Current plan checks, independent atomic Google claims, expired lease recovery, obsolete worker fencing and existing Business ordering |
| Google cache/retries/provider failures | MISSING | COMPLETE with controlled provider | Same owner/site/URL one-hour cache, original timestamps, three attempts, exponential/provider backoff, partial preservation; completed crawl never repeated |
| OpenRouter performance input | PARTIAL | COMPLETE with controlled provider | AI waits for terminal Google phase and receives minimized structured data; recommendations grounded in saved findings; prior completed AI preserved |
| Genuine saved AI recommendations | MANUAL VERIFICATION REQUIRED | MANUAL VERIFICATION REQUIRED | Real provider outcomes are recorded separately; no paid model or fabricated advice substituted |
| Existing frontend/report responsiveness | PARTIAL for Google data | COMPLETE locally | Mobile/desktop lab and scoped field sections, availability/retry states and active-only polling; 134 frontend tests and responsive Chrome checks |
| Security/configuration | PARTIAL for Google | COMPLETE locally with documented gaps | Backend-only keys, fixed hosts, public target validation, bounded resources, sanitized errors, private fields excluded; existing parser advisories remain |
| Local password reset demonstration | COMPLETE for console delivery | COMPLETE locally | Existing provider preserved; full password/entrypoint regressions cover token hashes, expiry, one-time/concurrent consumption, updated login and old-session revocation; earlier 67-check browser recovery evidence; README steps expanded |
| Issue severity and priority | COMPLETE in saved HTML/AI data | COMPLETE locally | HIGH/MEDIUM/LOW retained, severity-ordered display and filter; grounded AI priority; Google review priorities; no critical-security claims or new issue module |
| Historical audit comparison | PARTIAL | COMPLETE with controlled report fixtures; live multi-run performance remains unverified | Existing chart reused; version-safe health trend, prior/latest dates and changes, compatible mobile/desktop Lighthouse and scoped p75 field values, reused/missing/failed handling; no new API or persistence |
| Incremental Git commits | Existing history present | PRESERVED; no commit authorized | Five existing commits inspected; no history rewrite/staging/commit/push; suggested actual change groups in HANDOFF.md |
| Hosted demo account and recording | MANUAL VERIFICATION REQUIRED | MANUAL VERIFICATION REQUIRED | A separate regular local demo account was created and verified through normal registration/login/me/logout, with private credentials outside the repository; hosting/payment/provider gates prevent a verified paid hosted account or recording; three-minute outline and private delivery checklist prepared |
| CI and free hosting readiness | COMPLETE configuration | MANUAL VERIFICATION REQUIRED externally | Existing push/pull-request lint/tests/build workflow; no remote CI or deployment performed; persistent process required |

## Completed changes

- Added official PageSpeed v5 requests for the registered homepage, mobile and desktop, with repeated category parameters. Keys are optional. Real zero scores are retained; missing values remain absent.
- Added available LCP, CLS, FCP, Speed Index, TBT and TTFB, plus bounded Lighthouse optimization findings. No deprecated audit is assumed present.
- Added CrUX page/origin p75 LCP/INP/CLS, source/device/window metadata and optional direct API fallback. Lab TBT never substitutes for real-user INP. Field data uses Google's thresholds and assessment exception for missing INP.
- Saved normalized typed performance state on the existing AuditRun. No new collection, raw Google response, schema-less JSON, historical report backfill or duplicate report.
- Integrated independent Google claims, retries, cache and Business priority with the existing worker. Mobile/desktop data survives partial failures. Website/account/ownership/plan-capacity/URL checks run around processing. Google failure cannot alter the completed HTML audit.
- Extended the existing report UI and safe OpenAPI response; no new endpoint or dashboard. Corrected an existing null logout security alternative in OpenAPI to an empty security object, preserving the documented optional-auth behavior.
- Included available Google facts and grounded findings in existing AI input after performance settles. Existing AI/provider/billing/authentication contracts remain intact.

No dependencies were added, removed or upgraded. Existing uncommitted parser/job fixes and documentation were preserved. No .env credential was overwritten. No Prettier, root npm workspace, new plan, Analytics, Search Console, social login, PDF export or paid infrastructure.

## Configuration

Only four backend variables were introduced in env validation and .env.example:

| Variable | Default | Purpose |
| --- | --- | --- |
| PAGESPEED_ENABLED | true | Enable the independent Google phase |
| PAGESPEED_API_KEY | optional | PageSpeed project key; keyless requests depend on available quota |
| PAGESPEED_TIMEOUT_MS | 60000 | Each PageSpeed deadline, validated 1000-120000 ms |
| CRUX_API_KEY | optional | Direct field-data fallback; enable Chrome UX Report API |

No Google OAuth/client secret, Analytics property or Search Console credential is needed. A key enabled/restricted for both APIs can be configured in both key variables. Keys stay on the backend. Current local .env has none of these settings, so defaults and keyless PageSpeed apply; direct CrUX is skipped. Existing MongoDB/JWT/Razorpay/OpenRouter values were preserved.

Google requests are serialized per process with at least one second between starts and service-specific 429 cooldowns. Three total attempts honor exponential backoff and Retry-After up to 24 hours. Cache reuse is scoped to the same owner, site and exact URL and preserves actual measurement/fetch times. MongoDB token/lease predicates prevent obsolete writes; an external call accepted before a crash can still be repeated after recovery. Multiple processes multiply outbound concurrency and need shared quota coordination before scaling.

## Automated and API evidence

Baseline for this extension: 295 backend tests across 29 files and 121 frontend tests across 15 files passed, with both lint checks and the frontend build.

- Focused Google normalization/provider/lifecycle: 43 tests passed. They cover optional keys, actual controlled HTTP serialization/timeouts/abort/429/404, missing/zero metrics, units/thresholds, page/origin scope, cache freshness, partial failures, retry bounds, atomic claims, recovery/fencing, Business ordering, disabled/paused/changed sites, owner-only report reads and AI sequencing.
- Final full backend: 339 tests across 32 files passed, zero failures/skips; 124.26 seconds. An earlier new assertion expected empty keys instead of undefined; it was corrected without changing configuration semantics, verified in its 21-test suite, then the full run passed. No failing case was removed or skipped.
- Final frontend: 134 tests across 17 files passed, zero failures/skips, including compatibility/missing-data comparison and severity-ordering checks; lint and production build passed. Entry bundle 339.13 kB / 106.32 kB gzip; report chunk 29.23 kB / 8.80 kB gzip.
- Backend lint passed. This JavaScript backend has no build script; actual server.js startup is exercised by the browser harness.
- Postman collection lint: performance request, zero errors/warnings. OpenAPI 3.1 syntax lint: no issues after the existing logout security correction. Governance lint requires login and was not performed; no account/workspace was created.
- Controlled Postman simulation plus real Google provider, Express and disposable MongoDB: passed. HTTP 429 preserves one COMPLETED crawl, queues delayed performance retry, and CrUX 404 yields empty insufficient-data records. Saved owner report request: six assertions passed, no remote reporting. Artifact: C:/Users/Dell/AppData/Local/Temp/flowpilot-performance-qa-kWiT4o, including postman-result.txt and result.json. Fixtures are simulated and are not live measurements.

Final secret review checked 343 repository text files against configured private values and the separate demo password/email: zero matches. Actual .env files remain ignored/untracked, git diff --check passes, and zero files are staged.

Re-run commands are in README.md and postman/README.md. No tests were disabled, no signatures weakened and no automatic registration/login retries introduced.

## Live provider and browser evidence

Actual Chrome run: 30 checks passed, zero failures and no uncaught browser exceptions. Artifact directory: C:/Users/Dell/AppData/Local/Temp/flowpilot-frontend-qa-mHZt8a (result.json and screenshots). It used real frontend/backend startup, an isolated MongoDB 7.0.14 replica set and two real public URLs, with no mocked Google or AI response. Billing was explicitly mock; a genuine Razorpay payment was not performed.

| Website | Saved basic report | Actual schedule | Google outcome | AI outcome at observation end |
| --- | --- | --- | --- | --- |
| https://example.com/ | COMPLETED, one page, 64/100, html-v2; success 2026-12-27T06:24:06.809Z | Next 2026-12-28T06:24:06.809Z; 1440 minutes | FAILED after three attempts, GOOGLE_RATE_LIMITED; no mobile/desktop measurements | PENDING, AI_RATE_LIMITED; zero recommendations |
| https://example.org/ | COMPLETED, one page, 72/100, html-v2; success 2026-12-27T06:25:06.560Z | Next 2026-12-27T07:25:06.560Z; 60 minutes | FAILED after three attempts, GOOGLE_RATE_LIMITED; no mobile/desktop measurements | FAILED, AI_REQUEST_REJECTED; zero recommendations |

Registration, logout/login, safe website registration, labelled mock Pro activation, saved report/history/dashboard reads and frequency-disabled re-runs worked. Details/performance states had no horizontal overflow at 320/375/768/1024/1440 pixels. One page per site was inspected because no eligible same-origin internal links were found. Actual timing/check results can vary between runs; the health scoring algorithm was not changed.

The Google client encountered live rate limiting with no project key configured. No lab score or field metric is claimed. Direct CrUX was not called because CRUX_API_KEY is absent; controlled tests verify its success, scope and insufficient-data handling. GenuineAICompleted=false. The bounded observation waited up to 180 seconds for Google/AI terminal states and did not wait for every possible OpenRouter retry. The report remained COMPLETED throughout provider failures.

Only one real audit per website was created; manual frequency restrictions were not bypassed. Future schedule timestamps were verified, while actual hour/day recurrence and populated compatible live performance comparisons require later eligible runs and available provider quota. Controlled recurrence and comparison tests cover those paths. Earlier 67-check session/reset and mock-billing evidence remains in FINAL_VERIFICATION.md; the later history enhancements are covered separately by focused/full UI tests.

## Dedicated demo verification

The configured DEMO_USER_PASSWORD failed the existing registration/seed validation. Its value and all existing credentials were preserved. The configured demo account did not exist. A separate regular demo account was therefore created through the existing registration API on the configured development database, using an independently generated password stored only in a private temporary credentials file outside the repository.

Actual results: registration 201, login 200, authenticated /auth/me 200, ACTIVE USER, effective Free plan, and both verification sessions revoked through normal logout. No existing account password/status/role or subscription was changed. Only the declared User/RefreshSession indexes were initialized; no new schema or database reset. Database access used an explicit process-only DNS resolver, without changing operating-system DNS or .env.

Private credentials are delivered by local file link in the conversation, not this public documentation. Sanitized verification is stored alongside them. A hosted frontend/backend URL, verified Razorpay paid test subscription and screen recording remain unavailable. Activate Pro/Business through the normal verified checkout after merchant/provider setup; no payment was manually marked successful. See HANDOFF.md for the three-minute recording outline and delivery checklist.

## Remaining setup and limitations

- Supply an optional working PageSpeed project key/quota and an optional Chrome UX Report API key to verify real available device/field values. Some public sites lack sufficient real-user traffic; this remains insufficient data even with a key.
- OpenRouter free routing remains subject to provider availability, privacy settings and rate limits; obtain a genuine saved analysis before claiming live AI success.
- Razorpay local selection is mock; Test Mode keys exist but Pro/Business plan IDs are absent. The earlier read-only request returned HTTP 401. Supply a matching Test Mode key pair/plans and verify real checkout and signed webhook delivery. Mock checkout is not a Razorpay payment.
- Configured Atlas system SRV resolution previously returned querySrv ECONNREFUSED; isolated replica sets pass. Fix the approved resolver/network for normal application startup; no operating-system DNS or credential changes were made.
- Continuous cron/Google/AI execution needs a persistent Node process and MongoDB replica set. Sleeping Free web services and serverless HTTP cannot guarantee recurring execution. Future schedule timestamps plus controlled recurrence tests do not prove an hour/day-long live recurrence.
- Nine existing production parser dependency advisories remain (eight high, one moderate in the prior scan). Existing Node-worker deadline/heap controls reduce event-loop exposure but do not patch those dependencies. No forced incompatible downgrade was applied.
- Production reset-email delivery, hosted-origin cookies/CORS, remote CI, live URLs and recording still need authorized external verification. No deployment or paid resource was created.

## Files and Git

Runtime: backend/src/models/{AuditRun.js,auditPerformance.schema.js}; config/{env.js,logger.js}; providers/performance/google.provider.js; services/performance/{performanceErrors.js,normalizePerformance.js,performance.service.js}; existing audit {auditRun,report,auditWorker,scheduler}.service.js and AI {ai,aiReport}.service.js. Frontend: audit.api.js, performance.schema.js, auditComparison.js, components/{AuditPanel,PerformanceResults,AuditHistoryComparison}.jsx.

Verification: backend/tests/{performanceNormalization,googleProvider,performanceLifecycle,foundation}.test.js; fixtures/performance.js; scripts/verifyPerformance.js; scripts/qa/websiteChecks.js; scripts/verifyFrontend.js; frontend/src/tests/{performance,audit,auditComparison}.test.jsx; local Postman performance collection, simulation/mock/context and README.

Documentation: README.md, DECISIONS.md, SECURITY.md; docs/{AUDITS,AI,SCHEDULING,DEPLOYMENT,DELIVERY,HANDOFF,FILES,VERIFICATION,CORE_VERIFICATION,FINAL_VERIFICATION,PERFORMANCE_SCHEMA_PLAN,PERFORMANCE_VERIFICATION}.md; docs/openapi.yaml. Prior uncommitted crawler/parser, scheduling, handoff and billing-document changes are preserved and are not new performance work.

Repository is left with reviewable unstaged modifications and new files. No staging, commit, push, deployment, repository visibility change, external message or existing data deletion. The only new persistent demonstration data is the regular development account and its normally revoked verification sessions. Suggested commit message: feat: add background PageSpeed and Core Web Vitals reports.

References: [PageSpeed v5](https://developers.google.com/speed/docs/insights/rest/v5/pagespeedapi/runpagespeed), [Google field/lab assessment](https://developers.google.com/speed/docs/insights/v5/about), [CrUX API](https://developer.chrome.com/docs/crux/api).
