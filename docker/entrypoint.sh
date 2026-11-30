#!/bin/sh
# With local storage, start from the seed recipes the first time the data folder is empty.
set -e
if [ "${STORAGE:-s3}" = "fs" ] && [ ! -f "${DATA_DIR:-/app/data}/index.json" ]; then
  echo "entrypoint: seeding ${DATA_DIR:-/app/data} from /app/seed-data"
  cp -R /app/seed-data/. "${DATA_DIR:-/app/data}/"
fi
exec "$@"
