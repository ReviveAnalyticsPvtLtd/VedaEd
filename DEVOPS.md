# VedaEd DevOps, Docker & CI/CD Guide

This document describes the containerization architecture, local development workflows, environment configuration, GitHub Actions CI/CD pipelines, security controls, and troubleshooting procedures for **VedaEd**.

---

## 1. Docker Architecture

VedaEd uses a single-monorepo layout with two independently containerized applications orchestrated by [docker-compose.yml](./docker-compose.yml):

```
Browser (http://localhost:3000)
   ├──► frontend (nginx:1.27-alpine, non-root `nginx`, container port 8080 -> host 3000)
   │      ├── Serves static React build + SPA fallback + `/health`
   │      └── Reverse-proxies `/api/` and `/uploads/` -> `backend:5000` (when relative URLs are used)
   └──► backend (node:22-slim, non-root `node`, container port 5000 -> host 5000)
          ├── Express API (`/api/*`), static uploads (`/uploads/*`), health check (`/health`)
          ├── Persistent volume `veda_uploads` -> `/app/public/uploads`
          └── Connects to external MongoDB (default) or optional `mongo` service (`--profile local-db`)
```

### Key Design Choices
- **Frontend (`veda-frontend/Dockerfile`)**:
  - **Stage 1 (`node:22-alpine`)**: Copies `package.json`, `package-lock.json`, and `.npmrc` (`legacy-peer-deps=true`, required for React 19 peer dependency compatibility) first for Docker layer caching, installs dependencies with `npm ci`, and builds the production static bundle (`CI=false npm run build`).
  - **Stage 2 (`nginx:1.27-alpine`)**: Serves `/usr/share/nginx/html` via [veda-frontend/nginx.conf](./veda-frontend/nginx.conf) as the non-root `nginx` user on port `8080`, with gzip compression, immutable caching for `/static/`, security headers preserved across locations, `/api/` and `/uploads/` reverse proxying to `backend:5000` (using Docker DNS runtime resolution so standalone container checks also start cleanly), SPA fallback (`try_files`), and a `/health` endpoint.
- **Backend (`veda-backend/Dockerfile`)**:
  - **Stage 1 (`node:22-slim`)**: Installs production-only dependencies (`npm ci --omit=dev`) with `package.json` and `package-lock.json` layer caching. `node:22-slim` (Debian glibc) is used instead of Alpine so native addons (`@napi-rs/canvas` and `bcrypt`) work cleanly without shipping C++ build toolchains.
  - **Stage 2 (`node:22-slim`)**: Runs `node src/index.js` as the non-root `node` user (`NODE_ENV=production`, port `5000`), pre-creates `/app/public/uploads` with `node:node` ownership so named volumes inherit writable permissions, and runs a Node-based `HEALTHCHECK` against `GET /health`.
- **Optional Local Database (`--profile local-db`)**:
  - By default, `docker compose up` does **not** launch a duplicate MongoDB container because VedaEd typically connects to a managed MongoDB Atlas cluster via `db_Connect_String`.
  - When offline/local database execution is needed, enabling `--profile local-db` starts `mongo:7` with persistent storage (`veda_mongo_data`).

---

## 2. How to Install Docker

### Windows
1. Download and install **Docker Desktop for Windows** from https://docs.docker.com/desktop/setup/install/windows-install/ .
2. Enable the **WSL 2 backend** during installation (recommended).
3. Launch Docker Desktop and verify installation in PowerShell:
   ```powershell
   docker --version
   docker compose version
   ```

### macOS
1. Install **Docker Desktop for Mac** from https://docs.docker.com/desktop/setup/install/mac-install/ .
2. Verify:
   ```bash
   docker --version
   docker compose version
   ```

### Linux (Ubuntu/Debian)
Follow https://docs.docker.com/engine/install/ubuntu/ to install `docker-ce`, `docker-ce-cli`, `containerd.io`, and `docker-compose-plugin`, then add your user to the `docker` group:
```bash
sudo usermod -aG docker "$USER"
```

---

## 3. Running VedaEd Locally

### Fresh Clone Prerequisites (Docker Compose v2.24.0+)
1. Create `veda-backend/.env` from the tracked template:
   ```bash
   cp veda-backend/.env.example veda-backend/.env
   ```
   Set at minimum `db_Connect_String` and `JWT_SECRET` in `veda-backend/.env`.
2. *(Optional)* If you want to pass `REACT_APP_GOOGLE_CLIENT_ID` or override `FRONTEND_PORT`/`BACKEND_PORT` in Compose, create a root `.env` file (or export them in your shell):
   ```env
   REACT_APP_SERVER_URL=http://localhost:5000
   REACT_APP_API_URL=http://localhost:5000/api
   REACT_APP_GOOGLE_CLIENT_ID=your_google_client_id.apps.googleusercontent.com
   ```
   To route all frontend API and upload calls through Nginx on port `3000` instead of calling port `5000` directly, set `REACT_APP_SERVER_URL=` and `REACT_APP_API_URL=/api`.

### Option A: Docker Compose with Configured External MongoDB (Default)
1. Ensure `veda-backend/.env` exists and has a valid external `db_Connect_String` (never commit `.env`).
2. Build and start containers:
   ```bash
   docker compose up --build -d
   ```
3. Access the services:
   - Frontend: `http://localhost:3000`
   - Backend API: `http://localhost:5000` (or via Nginx proxy at `http://localhost:3000/api/...`)
   - Backend Health Check: `http://localhost:5000/health` (`{"status":"ok"}`)
   - Frontend Health Check: `http://localhost:3000/health` (`ok`)

### Option B: Docker Compose with Local MongoDB Container
1. Copy `veda-backend/.env.example` to `veda-backend/.env` (if not already done) and set:
   ```env
   db_Connect_String=mongodb://mongo:27017/veda-sms
   JWT_SECRET=replace_with_a_strong_local_secret
   ```
2. Start all services including MongoDB:
   ```bash
   docker compose --profile local-db up --build -d
   ```

### Option C: Non-Docker Local Development
Backend:
```bash
cd veda-backend
npm ci
npm run dev
```
Frontend (in a second terminal):
```bash
cd veda-frontend
npm ci
npm start
```

---

## 4. Building Docker Images Manually

### Build Backend Image
```bash
docker build -t veda-backend:local ./veda-backend
```

### Build Frontend Image
Create React App bakes `REACT_APP_*` values into the JS bundle at **build time** (pass only public client configuration as build args, never server secrets):
```bash
docker build \
  --build-arg REACT_APP_SERVER_URL=http://localhost:5000 \
  --build-arg REACT_APP_API_URL=http://localhost:5000/api \
  --build-arg REACT_APP_GOOGLE_CLIENT_ID=your_google_client_id.apps.googleusercontent.com \
  -t veda-frontend:local \
  ./veda-frontend
```

---

## 5. Managing Containers (Start, Inspect, Stop)

```bash
# Start in background
docker compose up -d

# Check container status and health
docker compose ps

# Follow logs
docker compose logs -f backend frontend

# Stop containers (preserves persistent uploads and DB volumes)
docker compose down

# Stop containers AND remove volumes (destructive: deletes local uploads & local-db data)
docker compose down -v
```

---

## 6. Environment Variables

### Backend (`veda-backend/.env`)
Reference template: [veda-backend/.env.example](./veda-backend/.env.example).

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No (default `5000`) | HTTP listen port |
| `db_Connect_String` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | JWT signing secret |
| `ENCRYPTION_KEY` | Recommended | 32-byte key for AES-256-GCM integration token encryption |
| `FRONTEND_URL` | Yes | Frontend URL for invite links (`http://localhost:3000` locally) |
| `PRODUCTION_FRONTEND_URL` | Optional | Production frontend URL override (`https://veda-ed.vercel.app`) |
| `API_BASE_URL` | Optional | Public backend `/api` base URL for OAuth callbacks |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth & Drive integration |
| `GEMINI_API_KEY` | Optional | Google Gemini API key for the Veda chatbot |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | Optional | SMTP settings for OTP & invitation emails |
| `CANVA_*`, `NOTION_*`, `ZOOM_*`, `DROPBOX_*`, `MICROSOFT_*`, `WEBHOOK_SECRET` | Optional | Integration adapters & webhook verification |
| `ENSURE_DEFAULT_ROLES`, `SEED_INTEGRATION_PROVIDERS` | Optional (`true`/`false`) | Startup seed toggles |
| `SUPERADMIN_RECOVERY_KEY` | Optional | Super Admin recovery flow key |

### Frontend (`veda-frontend/.env` / Build Arguments)
Reference template: [veda-frontend/.env.example](./veda-frontend/.env.example).

| Variable | Purpose |
| --- | --- |
| `REACT_APP_SERVER_URL` | Backend base URL (`http://localhost:5000`) |
| `REACT_APP_API_URL` | Backend API URL (`http://localhost:5000/api`) |
| `REACT_APP_GOOGLE_CLIENT_ID` | Public Google OAuth Client ID |
| `PUBLIC_URL` | Optional asset base path |

> **Security Rule**: Never place backend secrets (`JWT_SECRET`, `db_Connect_String`, `ENCRYPTION_KEY`, `GEMINI_API_KEY`, OAuth client secrets) in `REACT_APP_*` variables or frontend Docker build args, and never commit `.env` files.

---

## 7. GitHub Actions CI/CD

All workflows live in `.github/workflows/` and use path filters + npm/Docker Buildx caching:

| Workflow | File | Triggers | Checks |
| --- | --- | --- | --- |
| **Frontend CI** | [ci-frontend.yml](./.github/workflows/ci-frontend.yml) | Push / PR to `main` touching `veda-frontend/**` | `npm ci`, `npx eslint src --quiet`, `CI=true npm test -- --watchAll=false`, `CI=false npm run build`, advisory `npm audit --omit=dev --audit-level=high`, Docker build + `/health` smoke test |
| **Backend CI** | [ci-backend.yml](./.github/workflows/ci-backend.yml) | Push / PR to `main` touching `veda-backend/**` | `npm ci`, `node --check` across `src/**/*.js`, `npm test` (`node --test`), advisory `npm audit --omit=dev --audit-level=high`, Docker build + non-root `node` user verification |
| **Security Scan** | [security.yml](./.github/workflows/security.yml) | Push / PR to `main` + weekly Monday 03:00 UTC | Gitleaks full-history secret scan (`ghcr.io/gitleaks/gitleaks:v8.30.1`), production dependency audit for frontend & backend |
| **Guarded CD** | [cd.yml](./.github/workflows/cd.yml) | `workflow_dispatch` only | Re-runs verification and deploys only when explicitly enabled via repository variables + secrets |

All workflows declare explicit least-privilege `permissions: contents: read`.

---

## 8. Deployments (Vercel & Railway)

### Existing Architecture
- **Frontend (Vercel)**: Configured via [veda-frontend/vercel.json](./veda-frontend/vercel.json) (`npm install --legacy-peer-deps`, `npm run build`, output `build`). Production CORS in [veda-backend/src/app.js](./veda-backend/src/app.js) is configured for `https://veda-ed.vercel.app` and Vercel preview URLs.
  - **Recommended Vercel SPA Rewrite (Not Applied Automatically)**: Currently `vercel.json` has no `rewrites` rule, so refreshing nested routes (e.g., `/admin-front`) directly on Vercel can return `404`. When ready to enable SPA deep-linking on Vercel, add:
    ```json
    {
      "installCommand": "npm install --legacy-peer-deps",
      "buildCommand": "npm run build",
      "outputDirectory": "build",
      "rewrites": [
        { "source": "/(.*)", "destination": "/index.html" }
      ]
    }
    ```
    *Impact*: Vercel serves static files (`static/*`, `manifest.json`, icons) first and falls back unmatched frontend paths to `/index.html` instead of returning a Vercel `404`. API requests still go directly to Railway via `REACT_APP_API_URL`, so backend routes are unaffected. Also confirm `CI=false` is set in Vercel Project Environment Variables while lint warnings remain.
- **Backend (Railway)**: Configured with [veda-backend/railway.toml](./veda-backend/railway.toml) (`DOCKERFILE` builder targeting `Dockerfile`, `healthcheckPath = "/health"`).
  - **Railway Dashboard Requirements**:
    1. Set the backend service **Root Directory** to `veda-backend`.
    2. Configure all required backend environment variables (`db_Connect_String`, `JWT_SECRET`, `ENCRYPTION_KEY`, `FRONTEND_URL`, `PRODUCTION_FRONTEND_URL`, `API_BASE_URL`, `GEMINI_API_KEY`, SMTP, OAuth credentials).
    3. Ensure MongoDB Atlas Network Access permits Railway's outbound traffic.
  - **Railway Upload Volume Permissions (Security Guidance)**:
    - `veda-backend/Dockerfile` enforces `USER node` (never run the Node.js application as `root`).
    - **Recommended for production**: Store user-uploaded files in external object storage (e.g., Amazon S3, Cloudflare R2, or GCS) rather than local container disk, which makes the backend stateless and horizontally scalable.
    - **If attaching a Railway Volume at `/app/public/uploads`**: Railway mounts persistent volumes owned by `root:root`. Do **not** switch the backend process to run as `root` (`RAILWAY_RUN_UID=0` runs the app as root and is discouraged). Instead, if a Railway Volume must be used temporarily, use a tiny privilege-dropping entrypoint (`su-exec` or `gosu`) that only runs `chown -R node:node /app/public/uploads` at boot and immediately executes `node src/index.js` as `node`, or migrate uploads to object storage.

### Avoiding Duplicate Deployments
If Vercel and Railway already have **GitHub Auto-Deployment** enabled for `main`, [cd.yml](./.github/workflows/cd.yml) will **not** auto-trigger on `push` to `main`.

To deploy manually via GitHub Actions (for example, if you disable native GitHub auto-deploy on Vercel/Railway and want CI-gated deploys instead):
1. Configure GitHub **Repository Secrets** (`Settings → Secrets and variables → Actions`):
   - Frontend (Vercel): `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
   - Backend (Railway): `RAILWAY_TOKEN`, `RAILWAY_SERVICE`
2. Opt in via GitHub **Repository Variables**:
   - `ENABLE_CD_FRONTEND` = `true`
   - `ENABLE_CD_BACKEND` = `true`
3. Trigger **Actions → Production Deployment (Manual / Guarded) → Run workflow** and select `all`, `frontend`, or `backend`.

---

## 9. Troubleshooting

- **`npm ci` fails in `veda-frontend` with peer dependency conflicts**:
  Ensure [veda-frontend/.npmrc](./veda-frontend/.npmrc) (`legacy-peer-deps=true`) is present in the Docker build context (it is copied in Stage 1 of `veda-frontend/Dockerfile`).
- **`npm run build` fails on warnings when `CI=true`**:
  Create React App treats ESLint warnings as fatal when `CI=true`. Both `veda-frontend/Dockerfile` and `ci-frontend.yml` run `npx eslint src --quiet` (to fail on actual lint errors) and `CI=false npm run build` (to produce the production bundle).
- **`EACCES` writing uploaded files in backend container**:
  Ensure `/app/public/uploads` is owned by `node:node` (handled in `veda-backend/Dockerfile`). If you upgraded an older volume created as `root`, remove and recreate it (`docker volume rm vedaed_veda_uploads`) or `chown` it to UID `1000`.
- **MongoDB Atlas connection timeouts inside Docker**:
  Verify your Atlas Network Access IP allowlist permits your host/egress IP, and verify `db_Connect_String` in `veda-backend/.env`. Note [veda-backend/src/config/db.js](./veda-backend/src/config/db.js) sets `dns.setServers(["8.8.8.8", "1.1.1.1"])` for SRV record resolution.
- **CORS or Google Sign-In origin errors**:
  Access the frontend at `http://localhost:3000` (not `127.0.0.1:3000`) so it matches `app.js` CORS origins and Google Cloud OAuth Authorized JavaScript Origins.
- **Port `3000` or `5000` already in use**:
  Override host ports in a root `.env` file or inline when running Compose:
  ```bash
  FRONTEND_PORT=3001 BACKEND_PORT=5001 docker compose up -d
  ```
