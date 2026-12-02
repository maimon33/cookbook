#!/usr/bin/env bash
# One-time: upload the seed recipes to s3://$BUCKET/data/. Refuses to run if data already exists.
set -euo pipefail
: "${BUCKET:?set BUCKET}"
cd "$(dirname "$0")/.."
if aws s3 ls "s3://$BUCKET/data/index.json" >/dev/null 2>&1 && [ "${FORCE:-}" != "1" ]; then
  echo "s3://$BUCKET/data already has an index.json; set FORCE=1 to overwrite"; exit 1
fi
aws s3 sync data "s3://$BUCKET/data" --exclude "admins.json" --exclude "logs/*" \
  --cache-control "public, max-age=60, stale-while-revalidate=600" --content-type "application/json; charset=utf-8"
echo "seeded s3://$BUCKET/data"
