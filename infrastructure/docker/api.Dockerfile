# syntax=docker/dockerfile:1.7
# Cozomia API + worker image (same image, different command — ADR-004).
# Build from the repository root:  docker build -f infrastructure/docker/api.Dockerfile .

ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install -g pnpm@12.23.0 \
 && apt-get update && apt-get install -y --no-install-recommends tini ca-certificates openssl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

# ── Build: full install, generate Prisma client, compile api + its workspace deps ──
FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --filter "@cozomia/api..." --filter "@cozomia/config"
RUN pnpm --filter @cozomia/database generate \
 && pnpm --workspace-concurrency=1 --filter "@cozomia/api^..." build \
 && pnpm --filter @cozomia/api build

# ── Production dependencies only ──
FROM base AS prod-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
# Every workspace manifest is copied so the frozen lockfile matches; only api's deps are installed.
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/e2e/package.json apps/e2e/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY packages/validation/package.json packages/validation/
COPY packages/config/package.json packages/config/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile --prod --filter "@cozomia/api..."

# ── Runtime ──
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends tini ca-certificates openssl \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production TZ=Europe/Istanbul PORT=4000
WORKDIR /repo
# Ownership is set while copying (--chown). A separate `chown -R /repo` step rewrote every
# node_modules file into a second layer: slow, disk-heavy builds on the server.
COPY --from=prod-deps --chown=node:node /repo ./
COPY --from=build --chown=node:node /repo/apps/api/dist apps/api/dist
COPY --from=build --chown=node:node /repo/apps/api/assets apps/api/assets
COPY --from=build --chown=node:node /repo/packages/shared/dist packages/shared/dist
COPY --from=build --chown=node:node /repo/packages/validation/dist packages/validation/dist
COPY --from=build --chown=node:node /repo/packages/database/dist packages/database/dist
COPY --from=build --chown=node:node /repo/packages/database/prisma packages/database/prisma
COPY --from=build --chown=node:node /repo/packages/database/prisma.config.ts packages/database/prisma.config.ts
RUN mkdir -p /data/storage && chown node:node /data/storage
USER node
WORKDIR /repo/apps/api
EXPOSE 4000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/v1/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
