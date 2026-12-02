# ספר המתכונים · Cookbook

A Hebrew-first recipe site that works as a mobile app. Most of the work runs on the device: search, filtering, smart search, scaling servings, cook mode and timers. The server only does the things a browser can't do safely: sign-in, saving, AI calls and fetching recipe pages.

```
                 ┌──────────────── Cloudflare ────────────────┐
 phone / PWA ──▶ │  /           static PWA (S3, cached)        │
 (service        │  /data/*     recipes + index JSON (S3)      │
  worker,        │  /api/*      ──▶ API container (EC2/Docker) │──▶ S3 (data/), AI providers, Google
  offline)       └─────────────────────────────────────────────┘
```

## What's in the box

| Area | How |
|---|---|
| **Recipes DB** | One JSON per recipe (`data/recipes/<id>.json`) plus a compact `data/index.json`. Taxonomy (cuisine, course, main ingredient, diet, effort) lives in `data/taxonomy.json`. Collections are in `data/collections.json`. |
| **Search** | Runs entirely in the browser (`web/js/shared/search.js`). It's an inverted index that understands Hebrew: it strips niqqud, unifies final letters, peels prefixes (ו ה ב כ ל מ ש) and light plurals (ים / ות). It matches as you type, searches Hebrew and English together, and shows facet counts. Recipes sort by relevance, score, time or newest. |
| **Smart search** | Typing "ארוחת ערב איטלקית מהירה בלי גבינה" turns the sentence into filters. The local rules engine does this for free with no limits (`shared/rules.js`). Admins, and optionally everyone, can press Enter to ask the AI. |
| **Scoring** | Admins tap the stars on a recipe (tap the same star again for a half). The score feeds the ranking. |
| **AI engine** | Tasks: smart search, import from a URL or pasted text, translate he↔en, break the method into atomic steps with timers and per-step ingredients, draw a cover, suggest collections. Each request goes **premium → free → local rules**. Prompts live in `shared/prompts.js` and the task logic in `shared/ai-tasks.js`, shared by the API and the demo. |
| **URL import** | It reads schema.org `Recipe` JSON-LD first, which needs no AI. Then the model fills the gaps and translates. Every fetch is checked against private IP ranges (SSRF guard), on each redirect, with size and time limits. Remote images are copied into storage instead of hotlinked. |
| **Auth** | Cloudflare Access (Zero Trust) guards `/api/*` at the edge with an email one-time PIN. Only the admin emails are in the Access policy. The API then verifies the `Cf-Access-Jwt-Assertion` JWT (signature against your team's keys, issuer, AUD) and treats every verified Access user as an admin, so the Access policy's email list is the admin list. Viewers never sign in: recipes, the index and images are public static files. Mutations also require a custom header (CSRF). `AUTH_MODE=google` remains as an alternative. |
| **Files** | `STORAGE=fs` (a local folder) or `STORAGE=s3`. MinIO stands in for S3 in dev. Cloudflare cache purge runs after each edit (optional). |
| **Hebrew native** | RTL by default, using CSS logical properties so English (LTR) just works. Self-hosted variable fonts: Rubik for headings and Assistant for text (~74 KB, cached offline, no Google Fonts call). Every recipe field is `{he, en}`. Add a language by adding a dictionary in `web/js/i18n.js`. |
| **Mobile + PWA** | Bottom navigation, bottom sheets, a thumb-reach "cook mode" button, swipe between steps (direction-aware for RTL), 16px inputs so iOS doesn't zoom, safe-area insets. Manifest, maskable icons, app shortcuts and an install prompt (with an iOS hint). The service worker makes the shell offline-first: recipes are fresh when online and readable offline, images and fonts are cached, and an "update ready" banner appears after a deploy. |
| **Screen always on** | Cook mode keeps the screen awake automatically. There's a ☀ toggle on every recipe and a "keep the screen on for every recipe" setting. It uses the Screen Wake Lock API and re-acquires the lock when you come back to the tab. On browsers without the API it falls back to a 2 KB muted looping video. |
| **Timers** | Tap a step's timer chip. Timers run in parallel, survive navigation, dock above the nav like a mini player, and ring with sound + vibration. |
| **Slack** | `SLACK_WEBHOOK_URL` posts every new recipe to a channel. See the roadmap for more. |

## Run it

```bash
cp .env.example .env            # optional in dev
docker compose up               # http://localhost:8080  — Account → "Dev login" as dev@local = admin (dev only; Access isn't involved locally)
```

Without Docker: `npm install && npm run dev` (reads `.env` if present).

AI: put a Claude Console API key in `.env` as `ANTHROPIC_API_KEY`. Both tiers use it (free → `claude-haiku-5-5`, premium → `claude-sonnet-5-5`); production reads the same variable from the box's `.env`. Tests: `npm test`.

Optional dev profiles:
- `docker compose --profile s3 up` runs MinIO seeded from `./data`. Set `STORAGE=s3`, `S3_ENDPOINT=http://minio:9000`, `S3_FORCE_PATH_STYLE=true`, `S3_BUCKET=cookbook` and the MinIO keys from `.env.example`.
- `docker compose --profile ollama up` runs a local free model. Pull a model (`docker compose exec ollama ollama pull <model>`), then set `AI_FREE_BASE_URL=http://ollama:11434/v1` and `AI_FREE_MODEL=<model>`.
- `docker compose --profile prod up --build app-prod` runs the production image on :8081 with local files (`STORAGE=fs`). Production otherwise defaults to `STORAGE=s3` (EC2 deploy).
- Note: the `minio/minio` and `minio/mc` images are no longer pullable, so the `s3` profile currently fails to start.

Scripts: `npm run seed` (expand `scripts/seed-src.mjs` into `data/`), `npm run index` (rebuild `data/index.json`), `npm run build` (PWA → `dist/`), `npm run build:demo` (one self-contained `dist-demo/index.html`).

## AI configuration

| Tier | Who | Configure |
|---|---|---|
| Rules | everyone, always | nothing — runs in the browser |
| Free | listed admins only (daily cap) | `AI_FREE_PROVIDER=openai` + any OpenAI-compatible endpoint (Gemini, Groq, OpenRouter, Workers AI, Ollama) |
| Premium | admins only | `AI_PREMIUM_PROVIDER=anthropic`, `AI_PREMIUM_API_KEY`, `AI_PREMIUM_MODEL` |

Every model call, free or premium, requires a listed admin. The server checks it on each `/api/ai/*` request, behind Access. Viewers get keyword search plus the local rules engine, which costs nothing and has no limit. Free-tier quotas and model names change often, so check your provider's current list before setting `AI_FREE_MODEL`.

## Deploy (AWS + Cloudflare)

The live site deploys from GitHub to the shared maimons-infra host: see [deploy/README.md](deploy/README.md). The steps below describe the original stand-alone setup.

1. **S3 bucket** with two prefixes: the PWA at the root, data under `data/`.
   - Seed the data once: `BUCKET=... ./deploy/seed-s3.sh`.
   - Ship the client: `BUCKET=... ./deploy/deploy-static.sh`. This builds the bundle and sets cache headers: hashed assets are immutable, and `index.html`, `sw.js` and `config.js` are `no-cache`.
2. **API on EC2 through Cloudflare Tunnel**:
   - Attach an instance role with `deploy/iam-policy.json` (scoped to `data/*`).
   - Create a tunnel (Zero Trust → Networks → Tunnels) with a public hostname for your domain → `http://cookbook:8080`. Put its token in `.env` as `TUNNEL_TOKEN`.
   - Run `docker compose -f deploy/docker-compose.ec2.yml up -d --build`. `cloudflared` dials out, so the security group needs **no inbound ports**.
   - Required env vars: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ADMIN_EMAILS`, `S3_BUCKET`, `AWS_REGION`, `PUBLIC_URL`, `TUNNEL_TOKEN`.
3. **Cloudflare** with a proxied DNS record for the site:
   - `/api/*` goes to the EC2 origin. Use an Origin Rule (DNS-record override) or a small Worker route, and bypass the cache for `/api/*`.
   - Everything else goes to the S3 website endpoint, cached at the edge.
   - Set `CF_ZONE_ID`/`CF_API_TOKEN` (cache-purge permission) so admin edits show up at once.
   - *Simpler start:* point the whole hostname at the container (`SERVE_STATIC=true`, the default). It serves the built PWA and proxies `/data/*` from S3, and Cloudflare still caches it. You can move static hosting to S3 later without code changes, because `DATA_BASE_URL` and `PUBLIC_API_BASE` are just config.
4. **Cloudflare Access** (Zero Trust → Access → Applications → Add → Self-hosted):
   - Destination: `<your-domain>/api`. This covers every `/api/*` route, including `/api/login`.
   - Login method: **One-time PIN**.
   - Policy: Action *Allow*, Include → *Emails* → the admin addresses. Everyone on this list is an admin, so never widen the policy (e.g. to an email domain or *Everyone*).
   - Session duration: long (e.g. 1 month), so phones don't ask for a code daily.
   - Copy the app's **AUD tag** into `ACCESS_AUD` and your team domain (`https://<team>.cloudflareaccess.com`) into `ACCESS_TEAM_DOMAIN`.
   - Sign-in from the app is a full-page visit to `/api/login`. Access asks for the code, then sends the admin back to where they were; an unsaved editor draft survives the round trip. Sign-out goes to `/cdn-cgi/access/logout`.
   - Only admins count as Access users, so you stay well inside the free plan's 50 seats.

## Layout

```
web/                 PWA (vanilla ES modules, no framework, ~90 KB min)
  js/shared/         code shared with the API: text/Hebrew, search, rules, schema, prompts, AI tasks
  js/views/          home, recipe, cook mode, editor, import, collections, account, admin
  js/wakelock.js     keep-screen-on (Wake Lock API + video fallback)
  sw.js, manifest.webmanifest, icons/
api/src/             node:http server — auth, storage (fs|s3), AI providers, importer, repo
data/                seed data (taxonomy, collections, 17 bilingual recipes, index)
scripts/             seed, index, build, build-demo
deploy/              S3 + EC2 + IAM
test/                node --test (search, parsing, importer, API auth/CRUD)
```

## Roadmap / open questions

- **Slack** (still being decided). Options, cheapest first:
  - The new-recipe webhook (done).
  - A `/recipe <query>` slash command that answers from the same index.
  - Paste a link in a channel and get it imported as a draft for an admin to approve.
- Index sharding (by first letter or cuisine) once the index passes about 5 MB, to keep the first load small on mobile.
- Per-user favorites and shopping list, kept local-first and synced when signed in.
- A ratings history (per-admin votes) if a single editorial score stops being enough.
