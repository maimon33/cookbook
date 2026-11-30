# AI_STATE

## Purpose & stack
- Hebrew-first recipe site: client-side search PWA + small API with an admin-only AI engine.
- Node 22 (ESM, no framework), static client built with esbuild; Docker; S3 + Cloudflare (Access, Tunnel) in prod.

## Key files
- `api/src/config.js` → all config from env vars (see `.env.example`)
- `api/src/ai.js` → AI providers (`anthropic` Messages API, `openai`-compatible), tier fallback chain premium → free → rules
- `api/src/storage.js` → `fs` / `s3` storage drivers
- `docker/entrypoint.sh` → prod image entrypoint; seeds `/app/data` only when `STORAGE=fs`
- `docker-compose.yml` → local dev (`app` on :8080), optional profiles `prod`, `s3` (MinIO), `ollama`
- `.github/workflows/deploy.yml` + `deploy/deploy.sh` + `deploy/docker-compose.prod.yml` → GitHub → ECR → maimons-infra `deploy-service.yml` → SSM on the shared Frankfurt host (see `deploy/README.md`)
- `deploy/docker-compose.ec2.yml` → older stand-alone EC2 setup with its own tunnel (not used on the shared host)
- `api/src/importer.js` → single-page import (JSON-LD + page text) and `crawlSite` (same-origin BFS, ≤50 pages, SSRF-safe via `safeFetch`)
- `scripts/import-moms.mjs` → one-off importer for tweizer1983.github.io/moms-recipes (recipes are a JS literal in the site's bundle; evaluated in `vm` only after a no-calls check)
- `web/js/views/tags.js` (`#tags`), `web/js/views/coledit.js` (`#col-<id>`, `#col-new`) → admin tag manager and collection editor

## Conventions / decisions
- AI engine is Anthropic for both tiers: free = `claude-haiku-5-5`, premium = `claude-sonnet-5-5`.
- `ANTHROPIC_API_KEY` is shared by any tier whose provider is `anthropic`; `AI_<TIER>_API_KEY` overrides per tier.
- The key lives in `.env` both locally and on the host (`/opt/cookbook/.env`, no Secrets Manager).
- Prod: `cookbook.maimons.dev` on host `i-0103a5cecf6618658`, container `cookbook`, host networking on `127.0.0.1:3005` (`HOST` env). Host networking is needed because the instance metadata hop limit is 1. Data in `s3://maimons-cookbook-data/data/`. Access protects only `/api*`.
- Storage default: `fs` locally, `s3` when `NODE_ENV=production` (requires `S3_BUCKET`).
- Local `app-prod` compose profile pins `STORAGE=fs` (no working local S3 emulator).
- `npm run dev` loads `.env` via `node --env-file-if-exists`.

## Visual design (market-sign style)
- Palette tokens in `web/app.css` `:root`: lime-wash `#eef0e8`, za'atar ink `#1d2b26`, sumac `#9b2242` (var name `--tomato`), turmeric `#f2b705` (`--saffron`), za'atar green `#5e7a3a` (`--olive`). Old var names kept to avoid churn.
- Fonts (Google Fonts): Karantina 700 = `--display` (headlines, recipe titles, step numbers); Assistant = `--sans` (body). `web/fonts/*.woff2` are unused.
- Generated covers (`web/js/cover.js`) render the recipe name as a painted sign; sizing uses a per-glyph width estimate (`GLYPH`) tuned for Karantina Hebrew.
- Focus ring uses `--tomato` (turmeric fails contrast on the light background).
- `sheet()` in `web/js/ui.js` is a native `<dialog>` opened with `showModal()` (`closedby="any"` + pointer fallback for Safari); buttons with `data-close` close it.
- `#toast` lives in `index.html` as `popover="manual"` + `role="status"`; `toast()` re-shows it so it stacks above an open sheet.
- The `html` template helper renders `false` as an empty string: boolean ARIA values must be wrapped in `String(...)`.

- AI task `enrich` (admin page → "השלמה עם AI") fills time/servings/effort/taxonomy only where missing, unions tags, replaces steps with the model's split steps, adds English; Hebrew text is kept. Without an AI key the admin page shows a note instead of the button.
- Tag rename to an existing tag = merge; empty target = delete (`POST /api/admin/tags`). Tags live per language (`tags.he` / `tags.en`).
- Imported recipes credit the source in `source` + `author`; the `moms-recipes` collection description credits the site owner.

## Known issues
- `minio/minio` and `minio/mc` images are no longer pullable → `s3` compose profile is broken.
- Repo files are mode 600 on the host; the prod image (runs as `node`) can't read root-owned copies → `/entrypoint.sh: Permission denied`.
- Local `node_modules` has esbuild for the wrong platform; `npm run build` fails on the host (works in Docker).
- Production mode requires `ACCESS_TEAM_DOMAIN` + `ACCESS_AUD` (config throws otherwise), including the local `app-prod` profile.

## Session Log
### 2026-11-29 — Anthropic for both AI tiers; prod defaults to S3
- Added `ANTHROPIC_API_KEY` fallback in config; `.env.example` sets both tiers to Anthropic.
- `NODE_ENV=production` now defaults `STORAGE=s3`; entrypoint seeding default updated to match.
- `npm run dev` reads `.env`.
- Open: fix host file permissions / Dockerfile `COPY --chmod` for the prod image; pick a MinIO replacement if local S3 is needed.

### 2026-11-29 — Market-sign visual redesign
- New palette, Karantina + Assistant fonts, flat cards, sign-style generated covers, home tagline moved under the headline.
- Also updated `manifest.webmanifest`, `scripts/build-demo.mjs` fonts/theme color, AI cover palette in `js/shared/prompts.js`.
- Open: collection tiles crop sign text in non-4:3 cells; cook mode and sheets not screenshot-verified.

### 2026-11-30 — Accessibility fixes from modern-web-guidance review
- Sheets → native dialog; ingredient rows and step numbers are `aria-pressed` toggle buttons; recipe tabs have linked tabpanels + arrow keys + underline marker; quick chips expose `aria-pressed`; toast region present on load; servings/nav labels localized.
- Fixed pre-existing empty `aria-pressed` on AI-search and keep-awake toggles.
- Open: self-hosting fonts (Assistant woff2 already in `web/fonts/`, Karantina not); filter-sheet segment buttons still show state by style only.

### 2026-11-30 — 20 new Israeli / Middle Eastern seed recipes
- Added to `scripts/seed-src.mjs` and written to `data/recipes/` via `node scripts/seed.mjs` (37 total). New recipes have `sc: 0` (unrated); existing ratings untouched.
- Times include passive waiting (falafel soak, labneh straining), so those don't match the "30 min" filter.
- Not added to any collection (`data/collections.json` is only written by seed with `--force`).

### 2026-11-30 — Site import, moms-recipes import, tag & collection management, bulk AI enrich
- Imported 60 recipes from tweizer1983.github.io/moms-recipes without AI (Hebrew only, no times); collection `moms-recipes` + 4 added to `friday-night`. `lentil-soup` clashed → `mom-lentil-soup`. Two dressings had no method → generic step "לערבב היטב את כל המרכיבים".
- Import page: "ייבוא אתר שלם" crawls a site, review list (structured pages pre-checked), batch tags (default = host) + existing/new collection. Pages without JSON-LD need AI; JS-rendered sites can't be crawled.
- New: tags admin page, collection editor, "add to collection" in the recipe admin menu, tags fields in the recipe editor.
- Open: run "Enrich with AI" on the moms collection once `ANTHROPIC_API_KEY` is set (≈60 calls); demo build has no crawl.

### 2026-11-30 — GitHub deploy to the maimons-infra host (modelled on mosar)
- Added the deploy workflow, `deploy/deploy.sh` (disk check, health check, rollback to the previous image), `deploy/docker-compose.prod.yml`, `deploy/README.md`; `HOST` bind option; the Docker health check follows `PORT`.
- maimons-infra (uncommitted): `cookbook` added to the services map, `environments/prod/cookbook.tf` (bucket + host-role policy), and `cookbook` added to the GitHub role's allowed repos. `scaler` and `mindtrails` were also written into that Terraform list because they exist on the live role.
- Open:
  - Create the GitHub repo `maimon33/cookbook` and the `DEPLOY_TOKEN` secret.
  - Run the targeted terraform apply.
  - Create `/opt/cookbook/.env` on the host and seed the bucket.
  - A stale tfstate lock (2026-09-23) blocks normal plans.
  - A full apply carries unrelated drift (t3.large resize, monitoring teardown).
- Host prep (2026-11-30): `Services` tag now includes `cookbook`; `/opt/cookbook/.env` created via SSM with ADMIN_EMAILS + ACCESS_TEAM_DOMAIN (muddy-violet-0950). `ACCESS_AUD` set from the "cookbook /api" Access app. The Access module destination uri must equal the domain (no trailing `*`), or Cloudflare returns 12130. AWS profile is `maimon` (no `maimon33` profile exists).
