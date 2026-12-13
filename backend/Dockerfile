# syntax=docker/dockerfile:1

# ---- Build stage: full dependencies, Prisma client, TypeScript compile ----
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
COPY src ./src

# Prisma's config resolves DATABASE_URL when it loads; generate never connects.
ARG DATABASE_URL=postgresql://build:build@localhost:5432/build?schema=public
ENV DATABASE_URL=$DATABASE_URL
RUN npx prisma generate && npm run build

# ---- Migration stage: runs `prisma migrate deploy` as a one-off service ----
# Keeping the CLI here (instead of the runtime image) means the API image ships
# without development tooling.
FROM build AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- Runtime stage: production dependencies only, non-root user ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma

USER node
EXPOSE 5050

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5050/api/health || exit 1

CMD ["node", "dist/server.js"]
