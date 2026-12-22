# Кебабаріум

Fan site for rating shawarma/kebab spots. The default 3D map uses taller wraps for higher scores and shared plates for neighbouring places. Tap a crowded plate to choose a spot. Switch to the compact rating map for clusters or open the dashboard for city statistics. The browser remembers your choice.

The 3D overlay renders one instanced WebGL2 mesh and falls back to native columns if unavailable. The active feed polls every eight seconds while the tab is visible. Incoming published ratings trigger a map refresh, and the full list also refreshes every two minutes.

- `apps/worker` — Cloudflare Worker (Hono API, D1, six-hour sync, ten-minute review processing), also serves the web app.
- `apps/web` — Angular app.
- `packages/shared` — types, scoring and the rating colour/height scale shared by both.
- `docs/` — design spec, plan, mockup, deploy runbook.

## Develop

```bash
npm install
npm test                                   # all workspaces
npm -w apps/worker run db:migrate:local    # local D1 schema
npm -w apps/worker run db:seed:local       # dev-only sample places
npm run dev                                # wrangler dev (API + built web)
```

## Deploy

See the [production runbook](docs/DEPLOY.md), [current project plan](docs/ROADMAP.md) and [admin discovery guide](docs/places-pilot.md).
