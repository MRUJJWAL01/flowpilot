# FlowPilot frontend

React/Vite application with authentication, an account dashboard and responsive account settings.

```powershell
npm.cmd ci
npm.cmd run dev
```

Configure the backend first using the [project README](../README.md). The frontend defaults to /api/v1 through the Vite proxy on port 5173; frontend/.env.example documents optional overrides.

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

See [frontend architecture, routes, session behavior and local verification](../docs/FRONTEND.md). Access credentials remain in memory, refresh credentials use HttpOnly cookies, and registration/login are never automatically retried.
