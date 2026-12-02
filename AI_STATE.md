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
- `api/src/media.js` → "Get media" (`POST /api/admin/media`): per-slot prompts, Gemini image API (cover sent as reference for bg), Cloudflare fallback, Unsplash search
- `api/src/logs.js` → event log: local JSONL buffer (`LOG_FILE`, default `$TMPDIR/cookbook-events.jsonl`) pushed to storage `logs/YYYY-MM-DD.jsonl` on read, every 10 min and on SIGTERM/SIGINT
- `web/js/views/admin.js` → admin tabs `#admin/edit|ai|stats|data` (`#admin` = edit)
- `web/js/views/tags.js` (`#tags`), `web/js/views/coledit.js` (`#col-<id>`, `#col-new`) → admin tag manager and collection editor

## Conventions / decisions
- AI engine is Anthropic for both tiers: free = `claude-haiku-5-5`, premium = `claude-sonnet-5-5`.
- `ANTHROPIC_API_KEY` is shared by any tier whose provider is `anthropic`; `AI_<TIER>_API_KEY` overrides per tier.
- Secrets/settings: locally in `.env`. Prod: everything (API keys, `ADMIN_EMAILS`, `ACCESS_*`, AI providers/models, `GEMINI_IMAGE_MODEL`) lives in Secrets Manager `/platform/prod/cookbook/runtime` (one JSON object); `deploy/deploy.sh` writes it to `/opt/cookbook/secrets.env` (600) on every deploy, the container's only env file. Host role read access comes from maimons-infra `service_secret_names`. `/opt/cookbook/.env` on the host is no longer read (kept as a backup).
- Prod: `cookbook.maimons.dev` on host `i-0103a5cecf6618658`, container `cookbook`, host networking on `127.0.0.1:3005` (`HOST` env). Host networking is needed because the instance metadata hop limit is 1. Data in `s3://maimons-cookbook-data/data/`. Access protects only `/api*`.
- Storage default: `fs` locally, `s3` when `NODE_ENV=production` (requires `S3_BUCKET`).
- Local `app-prod` compose profile pins `STORAGE=fs` (no working local S3 emulator).
- `npm run dev` loads `.env` via `node --env-file-if-exists`.

## Visual design (warm kitchen palette, market-sign covers)
- Palette tokens in `web/app.css` `:root`: cream `#faf5ec`, dark brown `#2b211b`, terracotta `#b4472a` (var name `--tomato`), amber `#e0982e` (`--saffron`), olive `#5f7233` (`--olive`). Old var names kept to avoid churn. Terracotta/olive were darkened from `#c2502e`/`#6b7f3a` to pass 4.5:1 on cream.
- Fonts (Google Fonts): Karantina 700 = `--display` (headlines, recipe titles, step numbers); Assistant = `--sans` (body). `web/fonts/*.woff2` are unused.
- Generated covers (`web/js/cover.js`) are HTML `.sign` divs (not SVG): `container-type: size`, text sized in `cqi`/`cqh` so every tile of the same size gets the same type size (two tiers: titles > 16 chars use `.long`), max 3 lines with ellipsis, never cropped. Sign text uses class `.sign-t` because `.tile span` would otherwise restyle it.
- Focus ring uses `--tomato` (turmeric fails contrast on the light background).
- `sheet()` in `web/js/ui.js` is a native `<dialog>` opened with `showModal()` (`closedby="any"` + pointer fallback for Safari); buttons with `data-close` close it.
- `#toast` lives in `index.html` as `popover="manual"` + `role="status"`; `toast()` re-shows it so it stacks above an open sheet.
- Cook mode: a tap anywhere on the step area (not on a button/link, not while text is selected) advances to the next step.
- The `html` template helper renders `false` as an empty string: boolean ARIA values must be wrapped in `String(...)`.

- AI task `enrich` (admin page → "השלמה עם AI") fills time/servings/effort/taxonomy only where missing, unions tags, replaces steps with the model's split steps, adds English; Hebrew text is kept. Without an AI key the admin page shows a note instead of the button.
- Recipe media fields: `image` = header + card thumbnail (one image), `bg` = cook-mode background, `steps[i].image`, `credits` = Unsplash photographers. All are localized into `images/` on save except `images.unsplash.com` URLs (Unsplash API rules require hotlinking).
- "Get media" keys: `GEMINI_API_KEY` (+ optional `GEMINI_IMAGE_MODEL`: comma-separated, tried in order, default `gemini-3.1-flash-image,gemini-3.1-flash-lite-image,gemini-2.5-flash-image`; then Cloudflare if configured; all names confirmed to exist 2026-11-30), `UNSPLASH_ACCESS_KEY`. Each "Next" in AI mode stores a new file in `images/` even if discarded (no cleanup). The Unsplash download ping fires on preview, not on save.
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
- Open: cook mode and sheets not screenshot-verified. (Collection-tile cropping fixed 2026-11-30.)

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
- Live 2026-11-30: first push to main (59663a6) deployed end to end; https://cookbook.maimons.dev serves 97 recipes from S3, `/api/*` behind Access. Commits use repo-local author maimon33@gmail.com (repo is public).

### 2026-11-30 — Warm kitchen palette, HTML sign covers, tap-to-next in cook mode
- Palette A (cream/brown/terracotta/olive) across CSS, theme-color, manifest, demo build, cover palettes, AI-cover prompt.
- Covers rewritten from fixed 4:3 SVG (cropped by `slice`, per-tile font fitting) to container-query HTML signs.
- Open: signs whose background is the light palette color blend into the cream page (no edge); full home page hangs headless Chrome screenshots (use an isolated test page).

### 2026-11-30 — "Get media" (AI + stock images per recipe)
- Admin menu → "תמונות למתכון": slot (main/background/step N) × mode (AI/search), "אחרת" = next candidate, save writes the field.
- Cook mode shows `bg` (dimmed) and step images; recipe page shows step images + photo credits. Tests: `test/media.test.js` (stubbed Gemini/Unsplash).
- Open: no live key tested yet; the old "איור שער" (SVG cover) menu item still exists alongside; separate thumbnail slot not built (thumbnail = main image).

### 2026-11-30 — Prod API keys moved to Secrets Manager
- maimons-infra: `cookbook/runtime` added to `service_secret_names` (local.auto.tfvars) → secret `/platform/prod/cookbook/runtime` + host role read access (targeted apply, TF 1.10). Same apply deleted the unused `monitoring` ECR repo (images deleted first, user-approved) and codified the live `s3:ListBucket` on `maimons-infra` in `modules/identity`.
- Secret populated with the 3 keys from local `.env`; host verified it can read it (`jq` present).
- Then moved all host `.env` settings (ADMIN_EMAILS, ACCESS_*) plus AI provider/model lines into the same secret (11 keys); deploy no longer requires `/opt/cookbook/.env`.
- Open: takes effect on the next deploy (nothing pushed yet); delete host `.env` once a deploy has succeeded.

### 2026-12-01 — AI diff review, media from file/URL, bulk main images; per-step images removed
- AI edit review shows a per-section diff (`web/js/shared/diff.js`, LCS: lines for lists, words for strings).
- Get media: sources AI / search / file / URL. File and URL accept PNG, JPEG and WebP only, and phone photos are shrunk to ≤1600px client-side.
- Rule: never call an image model until the admin has picked a model or platform and pressed the button. The sheet has no default provider and nothing runs on open or on a slot or mode change. The admin "bulk images" card has no default source either.
- Bulk images (Admin): main image only, for all recipes or one collection, optionally only those missing one. Results are reviewed and only ticked ones are saved.
- Per-step images removed (judged excessive): there is no `step` slot, and `steps[].image` is no longer kept. Slots: `image`, `bg`.
- Open: the user saw a missing thumbnail after a new AI search. It could not be reproduced locally (search → save → header and home card both show the image).

### 2026-12-01 — Model prices in the admin UI
- `web/js/shared/prices.js` is a hand-maintained USD table, not fetched from providers.
  - Text: $/1M tokens per Claude model. One recipe task is assumed to be about 3K tokens in and 3K out (thinking included).
  - Images: $ per image for each Gemini model, Cloudflare, and Unsplash (free).
  - Update it when prices or `AI_*_MODEL` / `GEMINI_IMAGE_MODEL` change. A model missing from the table shows no price.
- Where prices show:
  - Free/premium buttons: price per recipe.
  - Get media and bulk-image model lists: price per image.
  - Bulk enrich and bulk images cards: a live total, "Estimate: ~$X for N recipes", that follows scope, "only missing", tier and source.
### 2026-12-02 — In-memory JSON cache over S3
- `jsonCache` in `api/src/storage.js` wraps the S3 driver: each `.json` key (hits and misses) is read from S3 once, then served from memory; our own put/del refresh it. Images are not cached (browser/Cloudflare/service worker handle them).
- Safe only because prod is a single container and the only writer. Files edited directly in the bucket appear after a restart (redeploy).
### 2026-12-02 — Site texts editor (every UI string, he/en)
- `texts.json` in storage holds admin overrides `{he: {key: text}, en: {...}}`; loaded at boot, applied in `t()` before the built-in `i18n.js` dictionary. Empty = default. `{1}`, `{2}` in an override stand for the arguments of function-valued strings.
- Admin page `#texts` (`web/js/views/texts.js`): all ~250 keys, searchable by key or visible text. `PUT /api/texts` (admin) sanitizes and saves.
- ✎ shortcuts: home tagline → `#texts`; collection page header and collection tiles → collection editor.
- Not covered: taxonomy labels (`taxonomy.json`: cuisines, effort…) and static `index.html` text.

### 2026-12-02 — Fix recipes stuck on the loading spinner
- `Recipe.mount` ran against the previously loaded recipe while the spinner showed, threw on the missing `.tabs`, and aborted routing before the new recipe was fetched. Now mount bails unless `app.recipe.id` matches the route.
- `Recipe.load` ignores late answers for a recipe the user already left (out-of-order responses replaced the newer recipe).
- `getRecipe` times out after 15s; the service worker's network-first answers from cache after 4s on a stalled connection.
### 2026-12-02 — Event log, stats tab, admin tabs, PWA install banner
- Events: `view` (server-side recipe JSON reads, approximate since browser and SW caches skip the server), `edit` (admin writes, with `by`), `ai` (task, tier, model, ms, ok), `media` (source key matches `prices.js`), `error` (5xx). `/data/logs/*` returns 404.
- Push = read + concat + put per day (S3 has no append), then truncate local; one promise queue serializes appends and pushes. A failed push keeps the local file and is retried.
- `GET /api/admin/stats` (uptime, memory, requests/errors since boot), `GET /api/admin/logs?days=N` (≤31; the Stats tab asks for 7 and computes usage and estimated $ client-side).
- Tests must set their own `LOG_FILE`: processes that share the default file push each other's events (a local `npm run dev` once pushed test events into `data/logs/`). `data/logs/` is gitignored, dockerignored and excluded from `seed-s3.sh`.
- Install banner (`installBanner` in `main.js`): after the 2nd visit (`cb.visits`) or the first opened recipe; "Not now" snoozes 30 days (`cb.installSnoozed`); iOS shows the Share hint.
- Two admins added 2026-12-02 (emails not recorded here: public repo). `ADMIN_EMAILS` in `/platform/prod/cookbook/runtime` updated (other 10 keys untouched); Cloudflare Access app "cookbook /api" allows all 3 emails (targeted TF apply). Admin role takes effect on the next deploy (the secret is read at deploy time).
### 2026-12-02 — Access policy is the admin list
- `auth.js`: a request with a valid Access JWT is `admin`; there is no viewer role in Access mode. `ADMIN_EMAILS` / `admins.json` now only matter for DEV_LOGIN and AUTH_MODE=google.
- Add or remove an admin = edit maimons-infra `local.auto.tfvars` cookbook `access_emails` + targeted apply on `module.cloudflare.cloudflare_zero_trust_access_application.site["cookbook"]`. No redeploy.
- Risk: widening the Access policy (domain, Everyone, other IdP) grants admin. `ADMIN_EMAILS` is still in the prod secret but unused there.
### 2026-12-02 — Structured event log with real tokens and cost
- AI providers report `{model, in, out}` via `onUsage` (Anthropic `usage.input_tokens/output_tokens`, OpenAI-style `prompt_tokens/completion_tokens`); `ai` events log the model actually used (fallback chain), `tokensIn`, `tokensOut`, `cost` (`tokenCost` in `prices.js`). `media` events log the image source actually used + `cost`.
- Stats tab log = table grouped by day: time, who (admin email / `anonymous` for views / `unknown` for 5xx), English action (`view`, `save`, `ai.<task>`, `image.generate|search|upload|url`, `error`), resource, tier·model, tokens, cost, duration, ✓/✗ + error line. `describe()` in `admin.js` normalizes old events too (no tokens → estimated cost).
- Admin added via Access only (targeted TF apply), no redeploy needed: 4 Access emails now.
