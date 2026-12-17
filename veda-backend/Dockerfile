# syntax=docker/dockerfile:1

# Stage 1: Install production dependencies with layer caching
FROM node:22-slim AS deps

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --omit=dev && npm cache clean --force

# Stage 2: Lightweight non-root production runtime
FROM node:22-slim AS runtime

ENV NODE_ENV=production \
    PORT=5000

WORKDIR /app

# Ensure uploads directory exists and is writable by non-root user (also preserves permissions on new named volumes)
RUN mkdir -p /app/public/uploads && chown -R node:node /app

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node public/uploads/.gitkeep ./public/uploads/.gitkeep

USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "src/index.js"]
