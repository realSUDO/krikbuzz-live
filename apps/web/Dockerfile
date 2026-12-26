# Multi-stage production image for @krikbuzz/web (Next.js 16 + Turbopack + Serwist).
# Build from repository root:
#   docker build -f apps/web/Dockerfile -t krikbuzz-web .

FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@12.29.0

# 1) Install workspace dependencies and run production Next.js + Serwist build
FROM base AS builder
ARG NEXT_PUBLIC_API_URL=same-origin
ARG NEXT_PUBLIC_WS_URL=same-origin
ARG GIT_SHA=prod

ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_WS_URL=${NEXT_PUBLIC_WS_URL}
ENV GIT_SHA=${GIT_SHA}
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @krikbuzz/web...

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @krikbuzz/web build && rm -rf apps/web/.next/cache

# 2) Runtime image (keeps builder node_modules so next.config.ts @serwist/turbopack loads cleanly)
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/apps/web/node_modules ./apps/web/node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/apps/web/package.json ./apps/web/package.json
COPY --from=builder --chown=node:node /app/apps/web/next.config.ts ./apps/web/next.config.ts
COPY --from=builder --chown=node:node /app/apps/web/tsconfig.json ./apps/web/tsconfig.json
COPY --from=builder --chown=node:node /app/apps/web/app/sw.ts ./apps/web/app/sw.ts
COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=node:node /app/apps/web/.next ./apps/web/.next

WORKDIR /app/apps/web
USER node
EXPOSE 3000

CMD ["./node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
