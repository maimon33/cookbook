# syntax=docker/dockerfile:1
# Targets:
#   dev   -> live-reload API + unbundled client from your checkout (docker compose up)
#   prod  -> bundled PWA in dist/ + API, data in S3 (or a mounted folder)

FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./

# ---------- dev ----------
FROM base AS dev
RUN npm ci
ENV NODE_ENV=development PORT=8080
EXPOSE 8080
CMD ["node", "--watch-path=api", "--watch-path=web/js/shared", "api/src/server.js"]

# ---------- build the static client ----------
FROM base AS build
RUN npm ci
COPY web ./web
COPY scripts ./scripts
COPY data ./data
RUN node scripts/build.mjs

# ---------- prod ----------
FROM node:22-alpine AS prod
ENV NODE_ENV=production PORT=8080 WEB_DIR=/app/dist DATA_DIR=/app/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY api ./api
COPY web/js/shared ./web/js/shared
COPY --from=build /app/dist ./dist
COPY data ./seed-data
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT}/healthz >/dev/null || exit 1
ENTRYPOINT ["/entrypoint.sh"]
CMD ["node", "api/src/server.js"]
