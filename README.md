# SmartHire AI — API Gateway

Centralized HTTP API Gateway for **SmartHire AI**, built with Node.js, Express 5, TypeScript, Zod, Pino, and `http-proxy-middleware`.

All frontend and external client traffic enters through this gateway (`http://localhost:3000` by default) rather than communicating directly with downstream microservices.

---

## Service Ports & Architecture

```text
Frontend (http://localhost:5173)
        │  VITE_API_BASE_URL=http://localhost:3000/api/v1
        ▼
API Gateway (http://localhost:3000)
        ├── GET /health                → Gateway liveness check
        ├── GET /api/v1/identity/health → Proxy → Identity Service GET /health
        ├── GET /api/v1/candidate/dashboard → Dashboard-service
        ├── /api/v1/admin/*            → Proxy → Identity Service
        └── /api/v1/auth/*             → Proxy → Identity Service /api/v1/auth/*
                                                  (http://localhost:3001)
```

---

## Environment Configuration

Copy `.env.example` to `.env` before running locally:

```powershell
# Windows (PowerShell)
Copy-Item .env.example .env
```

```bash
# Linux / macOS
cp .env.example .env
```

| Variable               | Default                 | Description                                                                                   |
| :--------------------- | :---------------------- | :-------------------------------------------------------------------------------------------- |
| `NODE_ENV`             | `development`           | Runtime environment (`development` \| `test` \| `production`)                                 |
| `PORT`                 | `3000`                  | HTTP port exposed by the API Gateway                                                          |
| `SERVICE_NAME`         | `api-gateway`           | Service identifier returned by `/health` and structured logs                                  |
| `LOG_LEVEL`            | `info`                  | Pino log level                                                                                |
| `CORS_ORIGIN`          | `http://localhost:5173` | Allowed frontend origin(s), comma-separated; `credentials: true` enabled for explicit origins |
| `IDENTITY_SERVICE_URL` | `http://localhost:3001` | Base URL of the upstream Identity Service                                                     |
| `PROXY_TIMEOUT_MS`     | `10000`                 | Upstream request timeout in milliseconds (`504 GATEWAY_TIMEOUT` on expiry)                    |

---

## Public vs Protected Routes

Public endpoints that do **not** require an `Authorization: Bearer <token>` header:

- `GET /health`
- `GET /api/v1/identity/health`
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/recruiter-register`
- `POST /api/v1/auth/verify-otp`
- `POST /api/v1/auth/resend-otp`
- `POST /api/v1/auth/login`
- `POST /api/v1/admin/login`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/google` and `GET /api/v1/auth/google/callback`
- `GET /api/v1/auth/github` and `GET /api/v1/auth/github/callback`

Other `/api/v1/*` routes require a Bearer token and return `401 UNAUTHORIZED` when missing.

> **Google OAuth Note:** When routing OAuth callbacks through the API Gateway on port `3000`, set `IDENTITY_ORIGIN=http://localhost:3000` in the Identity Service `.env` so its OAuth redirect URI targets the gateway callback URL.

---

## Local Development Startup Sequence

1. **Start shared infrastructure** (`d:\Smart Hire\infrastructure\infrastructure`):
   ```bash
   docker compose up -d --wait
   ```
2. **Start Identity Service** on port `3001`:
   ```bash
   npm run dev
   ```
3. **Start API Gateway** on port `3000`:
   ```bash
   npm run dev
   ```
4. **Start Frontend** on port `5173`:
   ```bash
   npm run dev
   ```

---

## Available Scripts

- `npm run dev` — Start development server with `tsx watch`
- `npm run typecheck` — Run TypeScript compiler type checking
- `npm run lint` — Run ESLint
- `npm run format:check` — Verify Prettier formatting
- `npm test` — Run Vitest unit tests and Playwright integration tests
- `npm run build` — Compile production JavaScript to `dist/`

## Candidate dashboard

The gateway proxies authenticated GET requests for `/api/v1/candidate/dashboard`
to `DASHBOARD_SERVICE_URL` (default `http://127.0.0.1:3006`). The client bearer
token and request ID are forwarded. Cookies and query parameters are omitted.
Dashboard-service owns Identity verification, composition and the read model.

### Dashboard authorization and shutdown checks

Run `npm run build` in the sibling Identity-service, Dashboard-service and Api-gateway checkouts, then run `npm run test:dashboard` in Api-gateway. The suite starts loopback servers on ephemeral ports. It uses real token signing, verification, account authorization and forwarding with isolated account and read-model fixtures. It does not need production credentials.

HTTP and WebSocket access require an active candidate. Dashboard checks the session with Identity before reading data or subscribing a socket. Unauthenticated sockets time out after seven seconds. On shutdown the gateway stops accepting upgrades, sends close code 1001 to connected clients and bounds cleanup to two seconds.
