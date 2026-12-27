# Local API checks

No workspace, login, upload or remote reporting is required for these saved requests.

```powershell
postman collection lint postman/collections/smoke
postman collection run postman/collections/smoke --env-var baseUrl=http://127.0.0.1:5000/api/v1 --no-report-events
postman collection lint postman/collections/performance
postman spec lint docs/openapi.yaml --issueType=syntax
```

The performance collection needs an owner accessToken, baseUrl and auditPath pointing to a completed report with performance state. Keep tokens in a private temporary environment; never commit them.

For repeatable controlled failure verification, run this simulation from the repository root in one terminal:

```powershell
postman simulation run postman/simulations/google-performance/google-performance.sim.yaml --port 48261 --no-history --output ndjson
```

In another terminal:

```powershell
cd backend
node scripts/verifyPerformance.js
```

The script uses a disposable loopback MongoDB replica set, actual Express/report routes and the real Google provider through a test transport pointed at the simulation. It verifies a saved completed crawl survives HTTP 429, schedules a retry, and records CrUX 404 as insufficient data. It runs six saved report assertions and removes the temporary bearer environment. All measurements in this run are controlled fixtures. No production data, real Google measurement or payment is created. PERFORMANCE_SIMULATION_URL can select another loopback simulation address. Stop the simulation with Ctrl+C afterward.

Provider and browser outcomes are recorded separately in docs/PERFORMANCE_VERIFICATION.md. The adjacent context file records the source and limits of the stand-in.


The authentication collection verifies browser GET rejection, POST login, authenticated profile, logout and session revocation. Supply baseUrl, frontendOrigin, loginEmail, loginPassword and expectedRole through a private environment or CLI variables. No credentials are saved in the collection. Session tokens exist only during the run, verification sessions are logged out, and login is never automatically retried. Run postman collection lint postman/collections/authentication before use. A failed deployed login is a real failure; passing local isolated checks does not prove the new code has reached hosting.
