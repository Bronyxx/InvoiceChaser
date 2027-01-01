# Invoice Chaser

[![CI](https://github.com/Bronyxx/InvoiceChaser/actions/workflows/ci.yml/badge.svg)](https://github.com/Bronyxx/InvoiceChaser/actions/workflows/ci.yml)
[![Deploy — Staging](https://github.com/Bronyxx/InvoiceChaser/actions/workflows/deploy-staging.yml/badge.svg)](https://github.com/Bronyxx/InvoiceChaser/actions/workflows/deploy-staging.yml)

> **Stripe Connect OAuth backend** — links merchant organisations to their Stripe accounts. Built as a learning project to practice production-grade CI/CD with GitHub Actions, Docker, Fly.io, Prometheus, and Grafana.

---

## Pipeline Diagram

```mermaid
flowchart TD
    A([Push to main / PR]) --> L[Lint\nESLint]
    A --> T[Test\nVitest + real PostgreSQL]

    L --> B[Build & Push\nDocker → GHCR]
    T --> B

    B --> S[Security Scan\nTrivy — fail on CRITICAL/HIGH]
    B --> K[Smoke Test\nhealthz · readyz · metrics]

    S --> D1
    K --> D1

    D1[Deploy → Staging\nFly.io rolling deploy]
    D1 --> W1[Wait for /healthz]
    W1 --> ST[Smoke Test Staging]
    ST -->|❌ fail| AL1[🚨 Slack Alert]

    ST -->|✅ pass| AP{Approval Gate\nGitHub Environment}
    AP -->|approved| D2[Deploy → Production\nFly.io rolling deploy]
    D2 --> W2[Wait for /healthz]
    W2 --> SP[Smoke Test Prod]
    SP -->|❌ fail| AL2[🚨 Slack Alert]
    SP -->|✅ pass| OK[✅ Slack — Deploy Succeeded]
```

---

## Architecture

```
Browser / Client
      │
      ▼
 Express API (port 3000)
      │
      ├─ GET  /healthz         → liveness probe
      ├─ GET  /readyz          → readiness probe (hits DB)
      ├─ GET  /metrics         → Prometheus scrape endpoint
      │
      ├─ GET  /api/orgs/connect-stripe/start    → redirects to Stripe OAuth
      └─ POST /api/orgs/connect-stripe          → exchanges code, stores encrypted token
              │
              ▼
        PostgreSQL (via Prisma 7 + @prisma/adapter-pg)
              │
              ├── Organization
              └── StripeConnection (encrypted access token, AES-256-GCM)

Observability stack (local dev):
  Prometheus (port 9090) ─scrapes /metrics─▶ Grafana (port 3001)
```

---

## Local Development

### Prerequisites

- Node.js 22+
- Docker Desktop

### Setup

```bash
# 1. Clone
git clone https://github.com/Bronyxx/InvoiceChaser.git
cd InvoiceChaser

# 2. Install deps
npm install

# 3. Configure env (never commit the real .env)
cp .env.example .env
# Edit .env with your actual Stripe test keys and a generated TOKEN_ENCRYPTION_KEY

# 4. Start PostgreSQL
docker compose up -d postgres

# 5. Run migrations
npx prisma migrate deploy

# 6. Start dev server (hot-reload)
npm run dev
```

### Full stack (app + Prometheus + Grafana)

```bash
docker compose up --build
```

| Service    | URL                       |
|------------|---------------------------|
| App API    | http://localhost:3000     |
| Prometheus | http://localhost:9090     |
| Grafana    | http://localhost:3001     |

> Grafana default login: `admin` / `admin`

---

## Running Tests

```bash
# Unit tests only — no DB needed, runs anywhere
npm test

# Unit + integration tests — requires postgres to be running
docker compose up -d postgres
npx prisma migrate deploy
INTEGRATION=true npm test
```

Integration tests are automatically **skipped** when `DATABASE_URL` is not set, so you never get failures in environments without a database.

---

## GitHub Secrets Required

Set these in **Settings → Secrets and variables → Actions**:

| Secret | Description |
|---|---|
| `TOKEN_ENCRYPTION_KEY` | Base64-encoded 32-byte AES key — same value as in `.env` |
| `FLY_API_TOKEN` | Your Fly.io API token (`fly auth token`) |
| `SLACK_WEBHOOK_URL` | *(Optional)* Slack Incoming Webhook URL for deploy alerts |

### GitHub Environment Setup (for approval gate)

1. Go to **Settings → Environments → New environment**
2. Name it `production`
3. Add yourself as a **Required reviewer**
4. The prod deploy job will pause until you click **Approve** in the Actions UI

---

## Deploying to Fly.io

### First-time setup

```bash
# Install flyctl
curl -L https://fly.io/install.sh | sh

# Login
fly auth login

# Create staging app
fly apps create invoice-chaser-staging --org personal

# Create prod app
fly apps create invoice-chaser-prod --org personal

# Set secrets on each app
fly secrets set \
  DATABASE_URL="..." \
  TOKEN_ENCRYPTION_KEY="..." \
  STRIPE_SECRET_KEY="..." \
  STRIPE_CONNECT_CLIENT_ID="..." \
  --app invoice-chaser-staging

# Same for prod
fly secrets set ... --app invoice-chaser-prod
```

> Fly.io Postgres: `fly postgres create --name invoice-chaser-db` then attach it to each app.

### Automatic deploys

- **Staging** — deploys automatically every time CI passes on `main`
- **Production** — triggered by publishing a GitHub Release, or manually via `Actions → Deploy — Production → Run workflow`

---

## Rollback Procedure

> This is a documented rollback you've actually done — keep this updated when you practice it.

### Step 1 — Identify the last known-good image

Go to **GitHub → Packages → invoice-chaser** (or `ghcr.io/bronyxx/invoicechaser`) and find the SHA tag of the last good deploy.

```bash
# List recent tags
fly releases --app invoice-chaser-prod
```

### Step 2 — Deploy the previous image

**Option A — Manual workflow dispatch** *(recommended)*
1. Go to **Actions → Deploy — Production → Run workflow**
2. Enter the old `image_tag` (e.g. `sha-a1b2c3d4e5f6...`)
3. Click **Run workflow** — the approval gate fires as normal

**Option B — CLI (emergency, bypass approval)**
```bash
fly deploy \
  --image ghcr.io/bronyxx/invoicechaser:sha-<old-sha> \
  --app invoice-chaser-prod \
  --strategy immediate
```

### Step 3 — Verify

```bash
bash scripts/smoke-test.sh https://invoice-chaser-prod.fly.dev
```

### Step 4 — Create a post-mortem issue

Open a GitHub issue describing:
- What broke and when
- Which image you rolled back to
- Root cause and fix

---

## Observability

| Endpoint | Purpose |
|---|---|
| `GET /healthz` | Liveness — is the process alive? |
| `GET /readyz` | Readiness — can we reach PostgreSQL? |
| `GET /metrics` | Prometheus text format — HTTP counters, histograms, Node.js process metrics |

Fly.io uses `/healthz` and `/readyz` to decide when to send traffic to a new deploy (configured in `fly.toml`).

### Key Prometheus metrics

| Metric | Type | Description |
|---|---|---|
| `http_requests_total` | Counter | Total HTTP requests, labelled by method/route/status |
| `http_request_duration_seconds` | Histogram | Request latency — use for p50/p95/p99 |
| `nodejs_heap_size_used_bytes` | Gauge | Node.js heap usage |
| `process_cpu_seconds_total` | Counter | CPU time consumed |

---

## Project Structure

```
invoice-chaser/
├── .github/
│   └── workflows/
│       ├── ci.yml               # lint → test → build → scan → smoke test
│       ├── deploy-staging.yml   # auto-deploy on main after CI
│       └── deploy-prod.yml      # approval-gated prod deploy
├── grafana/
│   └── provisioning/datasources/prometheus.yml
├── prisma/
│   ├── migrations/
│   ├── schema.prisma
│   └── seed.ts
├── scripts/
│   └── smoke-test.sh            # used by CI and deploy workflows
├── src/
│   ├── lib/
│   │   ├── db.test.ts           # integration tests (real DB)
│   │   ├── encrypt.ts
│   │   ├── encryption.test.ts   # unit tests
│   │   ├── logger.ts            # pino structured logger
│   │   └── metrics.ts           # prom-client registry
│   ├── index.ts                 # Express app entry point
│   └── stripe.ts
├── docker-compose.yml           # postgres + app + prometheus + grafana
├── Dockerfile                   # multi-stage build
├── fly.toml                     # Fly.io config
├── prometheus.yml               # Prometheus scrape config
└── vitest.config.ts
```

---

## Resources

- [GitHub Actions docs](https://docs.github.com/en/actions)
- [Fly.io docs](https://fly.io/docs/)
- [pino logger](https://getpino.io/)
- [prom-client](https://github.com/siimon/prom-client)
- [Trivy scanner](https://trivy.dev/)
- *Continuous Delivery* — Humble & Farley (concepts bible)
- [Google SRE Book — Release Engineering](https://sre.google/sre-book/release-engineering/)
