# Multi-stage production image for @krikbuzz/api AND @krikbuzz/worker.
# Build from repository root:
#   docker build -f apps/api/Dockerfile -t krikbuzz-api .

FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@12.29.0

# 1) Install full deps and compile TypeScript (@krikbuzz/api + @krikbuzz/shared)
FROM base AS builder
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @krikbuzz/api...

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @krikbuzz/api build

# 2) Install production-only dependencies (no tsx, drizzle-kit, eslint, tsc)
FROM base AS prod-deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --prod --filter @krikbuzz/api...

# 3) Minimal runtime image (shared by `api` and `worker` services)
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=prod-deps --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/api/drizzle ./apps/api/drizzle
# Compile-time workspace package @krikbuzz/shared stays source-only in git,
# so expose its tsc-compiled JS output to Node 22 at runtime inside the image.
COPY --from=builder --chown=node:node /app/apps/api/dist/packages/shared/src ./packages/shared/dist
RUN printf '{"name":"@krikbuzz/shared","version":"0.1.0","private":true,"type":"module","main":"./dist/index.js","exports":{".":"./dist/index.js"}}\n' > /app/packages/shared/package.json \
  && chown node:node /app/packages/shared/package.json

WORKDIR /app/apps/api
USER node
EXPOSE 3001

# Override command in docker-compose.prod.yml for the worker container:
#   ["node", "dist/apps/api/src/worker.js"]
CMD ["node", "dist/apps/api/src/index.js"]
