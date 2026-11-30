#!/usr/bin/env bash
# Build the PWA and push it to S3 with the right cache headers. Data under data/ is never touched.
#   BUCKET=my-cookbook GOOGLE_CLIENT_ID=... ./deploy/deploy-static.sh
set -euo pipefail
: "${BUCKET:?set BUCKET}"
cd "$(dirname "$0")/.."

npm run build

# content-hashed bundles: cache forever
aws s3 sync dist/assets "s3://$BUCKET/assets" --cache-control "public, max-age=31536000, immutable"
# icons: a day
aws s3 sync dist/icons "s3://$BUCKET/icons" --cache-control "public, max-age=86400"
# entry points: always revalidate so a deploy is picked up immediately
for f in index.html sw.js config.js manifest.webmanifest; do
  type=$(case "$f" in *.html) echo "text/html; charset=utf-8";; *.js) echo "text/javascript; charset=utf-8";; *) echo "application/manifest+json";; esac)
  aws s3 cp "dist/$f" "s3://$BUCKET/$f" --cache-control "no-cache" --content-type "$type"
done
# old hashed bundles are kept on purpose: open tabs and cached service workers may still ask for them

if [ -n "${CF_ZONE_ID:-}" ] && [ -n "${CF_API_TOKEN:-}" ] && [ -n "${PUBLIC_URL:-}" ]; then
  curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
    -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
    --data "{\"files\":[\"$PUBLIC_URL/\",\"$PUBLIC_URL/index.html\",\"$PUBLIC_URL/sw.js\",\"$PUBLIC_URL/config.js\"]}" >/dev/null
  echo "cloudflare: purged entry points"
fi
echo "deployed to s3://$BUCKET"
