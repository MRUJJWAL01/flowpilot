PART 08 — FLOWPILOT AI SUGGESTIONS INTEGRATION

Continue the existing FlowPilot MERN application
located at C:/lobby/flowpilot.

Parts 01–07 cover authentication, billing,
website management, audit engine and background
job scheduling.

Implement AI-powered website improvement suggestions
using OpenRouter and an available free AI model.

Do not rebuild existing modules.

1. PRE-IMPLEMENTATION

Review existing:

- AGENTS.md
- AuditRun model and structured audit report
- Background scheduler and worker
- Subscription entitlement service
- Existing environment configuration
- Website Details and Audit Report pages

Follow AGENTS.md.

Obtain user approval before creating a new
database entity or adding unapproved model fields.

Reuse existing approved fields wherever possible.

2. AI PROVIDER

Implement an AI provider service supporting
OpenRouter.

Responsibilities:

- Read API credentials from environment variables.
- Accept a structured audit report.
- Send a properly formatted AI request.
- Parse the provider response.
- Handle provider errors.
- Validate the generated recommendations.
- Return normalized structured suggestions.

Use the configured free model.

Keep the model identifier configurable because
free model availability can change.

Do not introduce unnecessary AI SDK dependencies
if the existing HTTP client is sufficient.

Never expose API keys to the frontend.

3. AI ENVIRONMENT CONFIGURATION

Use the project's existing configuration conventions.

Required for OpenRouter mode:

AI_PROVIDER=openrouter
AI_API_KEY=
AI_MODEL=

Optional:

AI_TIMEOUT_MS=60000
AI_MAX_RETRIES=3

Update backend/.env.example.

If credentials are missing, keep the application
functional and show a clear AI configuration error.

Do not fabricate AI-generated suggestions.

If the assignment's accepted mock approach is used,
clearly label deterministic recommendations as
mock suggestions rather than real AI output.

4. AUDIT REPORT ANALYSIS

Send only the structured audit report to the
AI provider.

Do not send:

- Raw website HTML.
- User passwords.
- JWT tokens.
- API keys.
- Private account information.
- Unnecessary personal information.

Include relevant audit information:

- Overall score.
- SEO score.
- Performance score.
- Accessibility score.
- Best practices score.
- Detected issues.
- Affected page URLs.
- Relevant measured metrics.

Treat all website-derived text as untrusted data.

Prevent website content from overriding the AI
analysis instructions.

Do not allow the AI model to invoke tools, modify
websites or execute commands.

5. AI RECOMMENDATION FORMAT

Instruct the AI model to act as a website
optimization specialist.

Generate practical, prioritized recommendations
based only on verified audit findings.

Cover:

- SEO improvements.
- Website performance.
- Accessibility.
- Content quality.
- Technical best practices.

Return a structured JSON response containing:

- summary
- recommendations

Each recommendation should contain:

- title
- category
- priority: HIGH, MEDIUM or LOW
- affectedPage
- problem
- evidence
- recommendedAction
- expectedBenefit
- difficulty: EASY, MEDIUM or HARD

Require recommendations to reference actual audit
findings.

Do not invent performance metrics, website issues
or guaranteed improvement percentages.

Validate the response structure before saving.

Handle invalid JSON or malformed model responses
without crashing the application.

6. DATABASE PERSISTENCE

Store AI results associated with the corresponding
AuditRun.

Use existing approved model fields if available.

Otherwise, propose the required fields and obtain
approval before changing the schema.

Suggested information:

- AI analysis status.
- Generated recommendations.
- AI provider.
- Model identifier.
- Generated timestamp.
- Attempt count.
- Error information.

Support statuses equivalent to:

- NOT_ELIGIBLE
- PENDING
- PROCESSING
- COMPLETED
- FAILED

Keep AI execution status separate from the
underlying audit completion status.

Ensure repeated processing of the same AuditRun
does not create duplicate AI results.

7. SUBSCRIPTION ENFORCEMENT

Reuse the existing entitlement service.

FREE:
- Audit report available.
- AI suggestions unavailable.

PRO:
- AI suggestions available.

BUSINESS:
- AI suggestions available.
- Existing priority scheduling behavior preserved.

Check entitlement before invoking the AI provider.

Enforce AI access on backend read and generation
endpoints, not just through frontend restrictions.

If a user downgrades to Free, preserve previous
AI records but restrict access according to the
current plan.

Do not make external AI requests for ineligible
users.

8. BACKGROUND AI EXECUTION

Integrate AI analysis into the existing background
execution workflow.

After a successful website audit:

- Save the completed audit report.
- Verify AI entitlement.
- Queue eligible AI analysis.
- Execute the AI request in the background.
- Validate and persist suggestions.
- Update AI processing status.

The audit must remain COMPLETED if AI generation
fails.

Reuse the existing worker infrastructure.

Do not run long AI requests inside HTTP handlers.

Implement bounded retry and backoff for:

- Provider rate limiting.
- Temporary provider errors.
- Network failures.
- Request timeouts.

Do not repeatedly retry invalid credentials or
permanent configuration errors.

Prevent duplicate AI requests caused by concurrent
workers or repeated processing.

9. API ENDPOINTS

Follow existing route conventions.

Implement equivalent functionality for:

GET /api/websites/:websiteId/audits/:auditId/suggestions

POST /api/websites/:websiteId/audits/:auditId/suggestions/retry

Requirements:

- Authentication.
- Website and audit ownership validation.
- Subscription eligibility validation.
- Completed audit requirement.
- Duplicate request protection.
- Appropriate HTTP response codes.
- Clear missing-configuration feedback.

Only allow retrying eligible failed or incomplete
AI analysis.

10. FRONTEND AI SUGGESTIONS

Update the existing Website Details and Audit
Report pages.

Create an AI Suggestions section containing:

- AI-generated summary.
- Prioritized recommendations.
- Category and severity badges.
- Affected webpage.
- Problem and supporting evidence.
- Recommended action.
- Expected benefit.
- Difficulty indicator.

Support:

- Loading and processing states.
- Completed AI results.
- Empty results.
- Failed AI analysis.
- Retry button.
- Missing configuration state.
- Free-plan upgrade notice.

Render model-generated text safely.

Do not render unsanitized HTML.

Reuse existing UI components and responsive layout.

Do not generate placeholder recommendations and
present them as genuine AI output.

11. DASHBOARD INTEGRATION

Display real AI-related information:

- AI eligibility based on subscription.
- Latest completed AI analysis.
- Number of available recommendations.
- High-priority recommendation count.

Provide navigation to the relevant Audit Report.

Do not fabricate unavailable statistics.

12. TESTING AND VERIFICATION

Add focused tests covering:

- Successful AI response.
- Invalid JSON response.
- Provider timeout.
- Rate limit handling.
- Missing API key.
- Invalid credentials.
- Retry exhaustion.
- Free-plan restrictions.
- Pro and Business access.
- Cross-account authorization.
- Duplicate AI request prevention.
- Audit completion when AI fails.

Mock provider responses for automated tests.

If a valid OpenRouter API key is configured,
perform a real end-to-end verification using an
actual saved audit report.

Save and display genuine AI recommendations.

Do not claim real AI verification succeeded if
only mock tests were executed.

Run relevant backend tests and frontend build.

13. DOCUMENTATION

Update README.md with:

- OpenRouter setup.
- Required environment variables.
- Free model configuration.
- AI troubleshooting instructions.

Update DECISIONS.md with:

- AI provider selection.
- Structured report input.
- Output schema validation.
- Retry and rate-limit behavior.
- Subscription restrictions.
- Handling of missing credentials.

Update SECURITY.md with:

- API key protection.
- Untrusted website content.
- AI output validation.
- Sensitive data exclusion.

14. GIT POLICY

Preserve all existing changes.

Do not automatically commit or push without
explicit user authorization.

Never commit environment secrets.

Provide a suggested commit message.

15. FINAL COMPLETION REPORT

Report:

- AI provider integration.
- Database changes.
- AI processing workflow.
- API endpoints.
- Frontend changes.
- Exact API key requirements.
- Environment variable names.
- Real or mock provider verification results.
- Tests and build results.
- Remaining limitations.
- Git status.

Implement Part 08 completely.

Do not start Part 09 automatically.