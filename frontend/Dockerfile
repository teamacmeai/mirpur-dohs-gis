FROM node:20-alpine AS deps
WORKDIR /app
COPY frontend/package.json ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

FROM node:20-alpine AS builder
WORKDIR /app
ARG BACKEND_INTERNAL_URL=http://backend:8000
ENV BACKEND_INTERNAL_URL=${BACKEND_INTERNAL_URL}
ARG NEXT_PUBLIC_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
ENV NEXT_PUBLIC_TILE_URL=${NEXT_PUBLIC_TILE_URL}
ARG NEXT_PUBLIC_TILE_ATTRIBUTION=""
ENV NEXT_PUBLIC_TILE_ATTRIBUTION=${NEXT_PUBLIC_TILE_ATTRIBUTION}
ARG NEXT_PUBLIC_MAP_CENTER=23.8375,90.3695
ENV NEXT_PUBLIC_MAP_CENTER=${NEXT_PUBLIC_MAP_CENTER}
ARG NEXT_PUBLIC_MAP_ZOOM=15
ENV NEXT_PUBLIC_MAP_ZOOM=${NEXT_PUBLIC_MAP_ZOOM}
ARG NEXT_PUBLIC_MAP_MAX_ZOOM=19
ENV NEXT_PUBLIC_MAP_MAX_ZOOM=${NEXT_PUBLIC_MAP_MAX_ZOOM}
ARG NEXT_PUBLIC_MAP_MAX_BOUNDS=""
ENV NEXT_PUBLIC_MAP_MAX_BOUNDS=${NEXT_PUBLIC_MAP_MAX_BOUNDS}
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY frontend/ .
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --chown=nextjs:nodejs docs ./docs
COPY --chown=nextjs:nodejs contracts ./contracts
COPY --chown=nextjs:nodejs README.md ./README.md

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server.js"]
