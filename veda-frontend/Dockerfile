# syntax=docker/dockerfile:1

# Stage 1: Build static React production bundle
FROM node:22-alpine AS builder

WORKDIR /app

# Install git in builder stage only and rewrite GitHub SSH/git:// URLs to HTTPS for public Git dependencies
RUN apk add --no-cache git ca-certificates \
  && git config --global url."https://github.com/".insteadOf "ssh://git@github.com/" \
  && git config --global url."https://github.com/".insteadOf "git+ssh://git@github.com/" \
  && git config --global url."https://github.com/".insteadOf "git@github.com:" \
  && git config --global url."https://github.com/".insteadOf "git://github.com/"

# Copy package manifests and .npmrc (legacy-peer-deps=true) first for layer caching
COPY package.json package-lock.json .npmrc ./

RUN npm ci && npm cache clean --force

# CRA embeds REACT_APP_* variables at build time (never pass secrets here)
ARG REACT_APP_SERVER_URL=http://localhost:5000
ARG REACT_APP_API_URL=http://localhost:5000/api
ARG REACT_APP_GOOGLE_CLIENT_ID=
ARG PUBLIC_URL=

ENV REACT_APP_SERVER_URL=$REACT_APP_SERVER_URL \
    REACT_APP_API_URL=$REACT_APP_API_URL \
    REACT_APP_GOOGLE_CLIENT_ID=$REACT_APP_GOOGLE_CLIENT_ID \
    PUBLIC_URL=$PUBLIC_URL \
    CI=false \
    GENERATE_SOURCEMAP=false \
    NODE_OPTIONS=--max-old-space-size=2048

COPY public ./public
COPY src ./src
COPY tailwind.config.js postcss.config.js ./

RUN npm run build

# Stage 2: Serve static bundle with non-root Nginx
FROM nginx:1.27-alpine AS runtime

RUN rm -f /etc/nginx/conf.d/default.conf

COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=builder --chown=nginx:nginx /app/build /usr/share/nginx/html

RUN chown -R nginx:nginx /var/cache/nginx /var/log/nginx /etc/nginx/nginx.conf

USER nginx

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
