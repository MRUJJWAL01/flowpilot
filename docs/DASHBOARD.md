# Dashboard and administration

GET /api/v1/dashboard/summary requires live authentication. It returns data.summary with real owner-scoped audit counts, latest-completed score averages, high-priority findings, current subscription/entitlements, recent activity, latest scores and entitled AI counts. Website counts/usage and upcoming schedules are null when the existing Website model is unavailable; no zero counts are fabricated.

GET /api/v1/admin/dashboard requires ADMIN and returns real account, effective-plan, audit and AI queue counts. Website counts are null if the website module is unavailable. Worker configuration flags describe configuration, not a guarantee of process health.

Existing administrative routes remain GET /api/v1/admin/users, GET /api/v1/admin/users/{userId} and PATCH /api/v1/admin/users/{userId}/status. Listing supports page, limit, search, role, status and plan (FREE/PRO/BUSINESS). Existing public account fields are retained; plan and websiteCount are added for administration. Expired/inactive paid subscriptions count as Free.

Status changes retain the existing protection against modifying administrative accounts, which also prevents self-disable and last-administrator deactivation. Regular account disable increments authVersion and revokes old sessions. Existing access tokens fail live authorization, login is blocked and background audit/AI processing checks account status. Reports and websites are retained. Re-enabling does not revive revoked sessions.

Frontend routes include /dashboard, /websites, /websites/:websiteId, /websites/:websiteId/audits/:auditId, /admin and /admin/users. Navigation and resource access use existing live session and role guards.

Website registration, lifecycle and Details are integrated through the approved model and shared safe transport. Dashboard statistics come from persisted records. Downgrade reconciliation runs on billing, website/dashboard reads and due discovery; dispatch independently rechecks current eligibility.