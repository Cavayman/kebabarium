# Deploying Кебабаріум to Cloudflare

The Cloudflare Worker in `apps/worker` serves the API and Angular app on [kebabarium.com](https://kebabarium.com). Scheduled sync runs every six hours. Due reviews are processed every ten minutes.
You can deploy first and add the third-party keys later — each feature switches on as soon as its secret exists.

| Without… | You get |
|---|---|
| any Google key | the open (MapLibre) map, no spots until Places sync runs |
| `GOOGLE_PLACES_KEY` | no automatic discovery of spots / Google ratings |
| `GOOGLE_MAPS_BROWSER_KEY` + `GOOGLE_MAP_ID` | (once Places is set) the Google map stays blank — set both together |
| `GOOGLE_OAUTH_CLIENT_ID` | New users cannot sign in to post production reviews or use private groups |
| `TURNSTILE_*` | Production reviews still require sign-in. Guest posting is limited to development. |
| `THREADS_TOKEN` | Threads tab shows "Threads тимчасово недоступний" |

## Updating production

1. Check the [release plan](ROADMAP.md) and compare the release branch with `origin/master`. From the root run `npm test`, `npm --prefix tools/places test`, `npm -w apps/worker run typecheck` and `npm run build`.
2. In `apps/worker` run `npx wrangler deployments status`, `npx wrangler d1 migrations list kebabarium --remote` and `npx wrangler deploy --dry-run`. Record the current version for rollback. Inspect any pending SQL before applying it. The discovery features require schema through `0025_discovery_samples.sql`. The sample rows are optional and private.
3. From the root run `npm run check-secrets` and `npm run deploy` after merging. The release script keeps the preceding build's hashed bundles, including web workers, for tabs that are still open. Keep the local `apps/web/dist/last-release.json` and `apps/web/dist/release-assets` together between deploys.
4. Run `node tools/release-smoke.mjs` from the release checkout. It checks production health, active city pages, localized strings, the admin shell and the new bundles. An anonymous request for `/api/admin/discover/sample?city=lutsk` must be denied. Leave venue publication and paid sync out of release checks.
5. If rollback is needed, use `npx wrangler rollback <previous-version-id>` in `apps/worker`, then repeat the checks. Worker rollback does not restore D1. Keep compatible additive migrations in place.

## Private boards release check

The root `npm run deploy` builds the web app, applies pending remote D1 migrations including `0007_friend_groups.sql`, then publishes the Worker. Check pending migrations and the target account before release. The new tables are additive. If the Worker must be rolled back, keep the tables so members retain their posts.

1. Sign in with a test account, open `/groups`, create a private group and copy the invitation from the members panel. Keep the full link out of public posts and screenshots. Share the city map for marketing.
2. Open the invitation in a second browser profile. Check that the fragment survives Google sign-in and the user must explicitly join. Share a place and vote 3 and 5 from the two profiles. Refresh the first board and verify 4.0 with two votes. Check that the public rating stayed unchanged.
3. Use a separate admin account at `/admin/groups`. Verify that pausing and restoring the test group works without revealing posts or invitations. Rotate the invitation as owner and verify the old link fails for a nonmember.
4. On a phone, open a place in 3D, try the giant view and close it. Verify camera return and marker stability. Check building coverage on the live vector map separately from the local MapLibre view.

## 0. One-time: Cloudflare login and database

```bash
cd apps/worker
npx wrangler login                     # opens the browser; log in to your Cloudflare account
npx wrangler d1 create kebabarium      # prints a database_id
```

Put the printed `database_id` into `apps/worker/wrangler.jsonc` (top-level `d1_databases`, not the `env.dev` one).

## 1. Required secrets

```bash
cd apps/worker
openssl rand -hex 32 | npx wrangler secret put SESSION_SECRET
openssl rand -hex 32 | npx wrangler secret put IP_HASH_SECRET
npx wrangler secret put ADMIN_EMAILS        # comma-separated, e.g. you@gmail.com
```

## 2. Deploy

```bash
npm run deploy          # from the repo root: builds web, applies D1 migrations remotely, wrangler deploy
npm run check-secrets   # ✓/✗ per secret, values are never printed
```

The URL is printed by wrangler: `https://kebabarium.<your-subdomain>.workers.dev`.

Smoke check:
- `https://…/api/health` → `{"ok":true,"env":"production"}`
- `https://…/api/cities` → contains `lviv`
- the home page shows the terminal boot screen, then the map.

## 3. Google (spots, ratings, map)

1. Google Cloud console → new project → **enable billing** (free monthly quotas still apply; the sync never exceeds the caps in `apps/worker/src/sync/config.ts`).
2. Enable **Places API (New)** and **Maps JavaScript API**.
3. Credentials → API key #1 = **server key**: restrict to *Places API (New)*. → `npx wrangler secret put GOOGLE_PLACES_KEY`
4. API key #2 = **browser key**: application restriction *HTTP referrers* → `https://kebabarium.<your-subdomain>.workers.dev/*` (add your domain later); API restriction *Maps JavaScript API*. → `npx wrangler secret put GOOGLE_MAPS_BROWSER_KEY`
5. Maps Management → **Create Map ID** (JavaScript, *Vector*, tilt and rotation on) → Map Styles → create a style → **Import JSON** → paste `apps/web/map-style/google-dark-lineart.json` → attach the style to the Map ID. → `npx wrangler secret put GOOGLE_MAP_ID`
6. Second budget fence (recommended): Quotas → *Places API (New)* → cap requests per day (e.g. 200), *Maps JavaScript API* map loads per day (e.g. 300).
7. First data: log in as admin → Адмінка → Синхронізація → «Запустити зараз: discovery» (or wait for the hourly cron).

## 4. Google sign-in

Google Cloud → APIs & Services → **OAuth consent screen** (External, app name «Кебабаріум», your email, privacy URL `https://…/privacy`) → **Credentials → OAuth client ID → Web application** → Authorized JavaScript origins: `https://kebabarium.<your-subdomain>.workers.dev`.
→ `npx wrangler secret put GOOGLE_OAUTH_CLIENT_ID` (the `…apps.googleusercontent.com` id; it is public, but kept as a secret for one place of config).

## 5. Cloudflare Turnstile (bot check for anonymous reviews)

Cloudflare dashboard → Turnstile → Add widget → hostname `kebabarium.<your-subdomain>.workers.dev`, mode **Managed**.
→ `npx wrangler secret put TURNSTILE_SITE_KEY` and `npx wrangler secret put TURNSTILE_SECRET`

## 6. Threads mentions

1. developers.facebook.com → Create app → use case **Access the Threads API**.
2. Permissions: `threads_basic`, `threads_keyword_search`.
3. Generate a **long-lived** user token for your Threads account → `npx wrangler secret put THREADS_TOKEN` (the cron refreshes it automatically before expiry).
4. Submit **App Review** for `threads_keyword_search` (needs the live URL, the privacy page `https://…/privacy` and a short screencast). Until it is approved, search only returns your own posts.

## 7. Changing the production domain

Workers → kebabarium → Settings → Domains & Routes → **Custom domain**. Then add the domain to: the Google browser key referrers, the OAuth origins, the Turnstile hostnames, and replace the contact email on `/privacy` (`apps/web/src/app/pages/privacy/privacy.page.html`).

## Local development

```bash
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
npm -w apps/worker run db:migrate:local
npm -w apps/worker run db:seed:local      # dev-only sample spots
npm -w apps/web run build
npm run dev                               # http://localhost:8787
```
