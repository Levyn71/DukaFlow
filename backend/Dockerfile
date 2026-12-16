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

# ---- Migration stage: Prisma CLI + schema only, so the one-off image stays small.
# (Previously inherited the full build stage, which pulled ~1.2 GB on a 1 GB VM.)
FROM node:24-alpine AS migrate
WORKDIR /app
RUN npm install prisma@7.10.1 dotenv --no-save && npm cache clean --force
COPY prisma ./prisma
COPY prisma.config.ts ./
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
