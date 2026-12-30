# syntax=docker/dockerfile:1

# Risotto Racing Coach: Next.js standalone server with a SQLite cache in /data.
FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# better-sqlite3 is a native module; build tools are only needed if no prebuilt binary matches.
FROM base AS deps
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci

# Development: `docker compose up` (compose.yaml, service web) mounts the sources and runs
# `next dev`, so edits on the host reload in the browser. Not used by the production image.
FROM deps AS dev
ENV HOSTNAME=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["sh", "-c", "npm install --no-audit --no-fund && npm run dev"]

FROM base AS build
# next build inlines the version into the client bundle; empty falls back to package.json.
ARG VERSION=
ENV VERSION=$VERSION
# Where the api is. Next bakes it in at build time: a value means user sessions, empty the single password (the Mac prod).
ARG API_ORIGIN=
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS run
# Set by `make deploy` and the release workflow, so `docker inspect` shows which release is running.
ARG VERSION=dev
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="Risotto Racing Coach" \
      org.opencontainers.image.version=$VERSION \
      org.opencontainers.image.revision=$GIT_SHA
ENV VERSION=$VERSION \
    GIT_SHA=$GIT_SHA \
    OTEL_RESOURCE_ATTRIBUTES=service.version=$GIT_SHA \
    NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/data
# The official image's "node" user (uid 1000) usually matches the owner of a bind-mounted folder.
RUN mkdir -p /data && chown node:node /data
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:3000/login',{redirect:'manual'}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
