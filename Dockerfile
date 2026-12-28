# Single-image deploy: Fastify serves the built SPA, the REST API and the
# embedded /mcp endpoint on one port (see server/src/app.ts).
FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Manifest layer first so `pnpm install` caches until deps actually change.
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY core/package.json core/
COPY server/package.json server/
COPY client/package.json client/
COPY mcp/package.json mcp/
RUN pnpm install --frozen-lockfile

COPY . .
# Optional: bake the SPA's bearer token so the UI works against an auth-enabled
# deployment (see deploy/README.md — anyone who can pull the image can read the
# token out of the bundle, so only build/push this privately).
ARG VITE_API_TOKEN=""
ENV VITE_API_TOKEN=$VITE_API_TOKEN
RUN pnpm build

FROM node:22-bookworm-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NODE_ENV=production
RUN corepack enable
WORKDIR /app
COPY --from=build /app ./

ENV PORT=3001 SOLAR_DB_PATH=/data/solar.db
EXPOSE 3001
VOLUME /data
CMD ["pnpm", "--filter", "server", "start"]
