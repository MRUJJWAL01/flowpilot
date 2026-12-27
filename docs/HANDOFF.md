# Demonstration checklist

Use a dedicated demo account and private credentials. Keep environment files, recovery links and developer network headers out of the recording.

## Two-to-four-minute recording

1. Sign up, sign out and sign in.
2. Open Billing and choose Pro. Complete the labelled mock payment, or a genuine Razorpay Test Mode checkout once its keys/plans/webhook are verified. State which provider is shown.
3. Add a real public website. Show queued/running status and let the background worker save its report; initial discovery takes up to one minute.
4. Open scores, severity-ordered issues, available mobile/desktop PageSpeed and page/origin CrUX results, audit history and the next scheduled time. Open Compare audits when at least two compatible reports exist. Keep lab and field data distinct; show genuine unavailable states.
5. Show genuine saved AI recommendations for the paid account after the free provider succeeds. If the provider rejects the request, show that actual state and state that AI verification is incomplete.
6. Briefly show an additional real website and the admin user list if time permits.

## Manual delivery steps

- Resolve the current database DNS, free AI availability and any selected Razorpay Test Mode configuration in PERFORMANCE_VERIFICATION.md.
- Deploy only to an explicitly authorized account, then verify actual frontend/backend URLs and cookie behavior.
- Create dedicated demo credentials with demo:seed; share them privately and verify login before use.
- Review changes and secrets, then make meaningful commits/push only when authorized. Verify the resulting GitHub Actions run and repository visibility.
- Record the verified workflow and supply its recording link and actual application URLs privately. No recording, external message or repository visibility change is automatic.

Console password recovery is acceptable for the local demonstration. Production email delivery remains a separate limitation. A sleeping backend cannot promise continuous scheduled audits.


## Suggested three-minute recording

| Time | Actual application action |
| --- | --- |
| 0:00-0:20 | Sign in with the dedicated non-admin demo account |
| 0:20-0:50 | Open Billing and complete verified Razorpay Test Mode checkout, or explicitly identify local mock billing |
| 0:50-1:15 | Register a real public website and show the queued initial audit |
| 1:15-2:00 | Open its saved report: health, important issues, available mobile/desktop lab data and scoped field data |
| 2:00-2:30 | Show saved AI recommendations for the eligible plan, or the real provider failure and its verification limit |
| 2:30-3:00 | Show actual history, compatible score comparison, monitoring interval and next scheduled time |

Prepare legitimate saved reports beforehand and cut waiting time transparently if needed. Do not bypass audit frequency, invent measurements, mark an unverified payment successful or put secrets in the recording. The recording itself is a remaining manual deliverable while live hosting/payment/provider access is unavailable; no video or sharing link has been created.

## Dedicated account and delivery record

Use the existing demo:seed command with private DEMO_USER_NAME, DEMO_USER_EMAIL and DEMO_USER_PASSWORD on the selected database. It preserves existing accounts and creates a regular USER without paid privileges. Verify login through the actual frontend, then activate Pro/Business using the normal verified payment flow. A mock subscription is suitable only for an explicitly labelled local mock demonstration. No administrator account or direct database subscription edit substitutes for a genuine paid test flow.

Frontend live URL: unavailable; no configured deployment target. Backend live URL: unavailable. Dedicated hosted demo credentials: not created; deliver privately only after the target and login are verified. Repository: https://github.com/MRUJJWAL01/flowpilot.git; visibility is unverified. Local setup and recovery instructions: README.md. Payment instructions: RAZORPAY.md. Worker/hosting instructions: SCHEDULING.md and DEPLOYMENT.md. API/provider and real-site evidence: PERFORMANCE_VERIFICATION.md.

Commit history was inspected and preserved. No commit is authorized in the current session. Suggested groups for later review are the actual Google integration, report severity/comparison, focused tests and documentation. Do not create billing/authentication commits without actual corresponding code changes, and keep prior unrelated changes separate. No history rewrite, squash, staging, commit or push was performed.


Local demo preparation completed on 2026-12-27: a separate ACTIVE USER was created through normal registration and verified through login, authenticated profile and logout on the configured development database. Its plan is Free; no subscription was edited or payment marked successful. Credentials were stored privately outside the repository and delivered separately. The configured DEMO_USER_PASSWORD failed current seed validation and was preserved. No hosted account or real paid checkout is claimed. An explicit process-only DNS resolver was needed; normal system DNS still requires correction.
