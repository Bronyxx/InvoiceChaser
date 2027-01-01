# syntax=docker/dockerfile:1

# ─────────────────────────────────────────────────
# Stage 1: Builder
# Install ALL deps (including dev), generate Prisma
# client, then compile TypeScript to JavaScript.
# ─────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app


# Layer-cache npm install separately from source code
COPY package*.json ./
RUN npm ci

# Copy source and config
COPY tsconfig.json prisma7.config.ts ./
COPY prisma ./prisma
COPY src ./src

# Generate Prisma client (outputs to src/generated/prisma,
# then gets compiled into dist/ by tsc below)
RUN npx prisma generate

# Compile TypeScript → dist/
RUN npm run build

# ─────────────────────────────────────────────────
# Stage 2: Runner (production image)
# Only production deps + compiled output.
# Runs as a non-root user for security.
# ─────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app
RUN apk upgrade --no-cache

# Create a dedicated non-root user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Install production deps only
COPY package*.json ./
RUN npm ci --omit=dev \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm

# Copy compiled application from builder
COPY --from=builder /app/dist ./dist

# Drop privileges
USER appuser

EXPOSE 3000

# Healthcheck so Docker (and compose) know when the container is ready
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:3000/healthz || exit 1

CMD ["node", "dist/index.js"]
