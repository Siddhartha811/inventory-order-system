# Inventory & Order Management System

![CI](https://github.com/Siddhartha811/inventory-order-system/actions/workflows/ci.yml/badge.svg)

A full-stack TypeScript application for managing products, stock and orders, built around **correctness under concurrency**: atomic order creation, idempotent requests, a full audit trail and a stock ledger that can be reconciled.

**Live demo:** https://inventory-order-system-khaki.vercel.app

| Role | Email | Password |
|---|---|---|
| Admin | `admin@demo.dev` | `Demo@12345` |
| Manager | `manager@demo.dev` | `Demo@12345` |
| Staff | `staff@demo.dev` | `Demo@12345` |

> The API runs on a free tier that sleeps when idle, so the first request after a quiet period can take up to a minute. The demo data is public and may be reset at any time.

![Dashboard](docs/screenshots/dashboard.png)

## Highlights

- **Atomic orders.** Creating an order checks stock, decrements it, writes the order, the stock ledger and the audit log, and stores the idempotency record in a single MongoDB transaction. It all succeeds or none of it does.
- **No overselling.** Stock is decremented with a conditional atomic update (`stock >= quantity`), so parallel requests can never push it below zero.
- **Idempotency keys.** Retrying `POST /orders` with the same `Idempotency-Key` returns the original response instead of creating a duplicate. The same key with a different payload is rejected (422).
- **Audit log.** Every important change records who did it and the values before and after, written in the same transaction as the change.
- **Stock ledger and reconciliation.** Every stock change is a ledger row, and a report proves each product's stock equals the sum of its ledger.
- **Security.** Role-based access control, JWT access tokens kept in memory, rotating refresh tokens in HttpOnly cookies with reuse detection, bcrypt, rate limiting and strict input validation.
- **Tested for real.** Over 200 integration tests run against a real MongoDB replica set, including parallel-request tests for duplicates, overselling and rollbacks. CI runs them on every push.

## Screenshots

| | |
|---|---|
| ![Products](docs/screenshots/products.png) | ![New order](docs/screenshots/new-order.png) |
| ![Order detail](docs/screenshots/order-detail.png) | ![Audit log](docs/screenshots/audit-log.png) |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, TypeScript, Tailwind CSS, TanStack Query, React Router, react-hook-form, Zod, Recharts |
| Backend | Node.js, Express 5, TypeScript, Mongoose, Zod |
| Database | MongoDB Atlas (replica set, multi-document transactions) |
| Testing | Jest, Supertest, mongodb-memory-server |
| Delivery | GitHub Actions (CI), Dependabot, Vercel (frontend), Render (API) |

## Architecture

```mermaid
flowchart LR
  U[Browser] -->|HTTPS| V["Vercel<br/>React + Vite SPA"]
  V -->|"/api/* rewrite"| R["Render<br/>Express API"]
  R -->|"Mongoose + transactions"| M[("MongoDB Atlas<br/>replica set")]
```

The browser only ever talks to one origin: Vercel forwards `/api/*` to the API. That keeps the `SameSite=Strict` refresh cookie working and removes any CORS surface.

### Creating an order

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant D as MongoDB
  C->>A: POST /orders with Idempotency-Key
  A->>D: start transaction
  A->>D: look up the idempotency key
  alt key already used
    A-->>C: replay the stored response
  else new key
    loop each item, in product id order
      A->>D: decrement stock only if enough is left
    end
    A->>D: insert order, ledger rows, audit log and key record
    A->>D: commit
    A-->>C: 201 Created
  end
```

### Data model

```mermaid
erDiagram
  USER ||--o{ ORDER : creates
  ORDER ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : "snapshotted into"
  PRODUCT ||--o{ STOCK_MOVEMENT : "has ledger"
  ORDER ||--o{ STOCK_MOVEMENT : causes
  USER ||--o{ AUDIT_LOG : performs
  USER ||--o{ REFRESH_TOKEN : owns
  USER ||--o{ IDEMPOTENCY_KEY : owns
```

Order items are embedded in the order with a **snapshot** of the name and price at purchase time, so old orders never change when a product is edited.

## Key design decisions

- **Money is stored as integer paise**, never floating point.
- **Transactions plus conditional updates.** The transaction gives all-or-nothing; the conditional update `stock >= qty` gives correctness under concurrency. Neither is enough alone.
- **Idempotency record written in the same transaction as the order**, so a key can never exist without its order. A concurrent duplicate hits a write conflict, is retried by the transaction helper, then finds the committed key and replays the response.
- **Items are processed in product-id order** so concurrent multi-item orders always touch documents in the same sequence.
- **Order numbers are date plus a random suffix**, not a sequential counter. A counter document would make every order creation conflict with every other one.
- **Tokens:** a 15-minute access token held in memory, plus an opaque refresh token stored hashed in the database and rotated on every use. Replaying a rotated token after a short grace window revokes all sessions.
- **Role rules live in one place on the server.** The UI only hides what a role can't do; the API enforces it.
- **Soft delete for products**, because orders and the ledger reference them.

## Roles

| Capability | Admin | Manager | Staff |
|---|---|---|---|
| View products and orders | ✅ | ✅ | ✅ |
| Create orders; confirm and ship | ✅ | ✅ | ✅ |
| Mark delivered, cancel orders | ✅ | ✅ | ❌ |
| Manage products, adjust stock | ✅ | ✅ | ❌ |
| Reports, audit logs | ✅ | ✅ | ❌ |
| Manage users | ✅ | ❌ | ❌ |

## API overview

Base path `/api/v1`. Success: `{ "success": true, "data": ..., "meta"?: ... }`. Error: `{ "success": false, "error": { "code", "message", "details"? } }`.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/change-password`, `GET /auth/me`, `POST /auth/register` (admin) |
| Users (admin) | `GET /users`, `PATCH /users/:id` |
| Products | `GET`/`POST /products`, `GET`/`PATCH`/`DELETE /products/:id`, `POST /products/:id/stock-adjustments`, `GET /products/:id/stock-movements` |
| Orders | `GET /orders`, `POST /orders` (`Idempotency-Key` header), `GET /orders/:id`, `PATCH /orders/:id/status`, `POST /orders/:id/cancel` |
| Reports | `GET /reports/sales-summary`, `top-products`, `orders-by-status`, `low-stock`, `inventory-valuation`, `stock-reconciliation` |
| Audit | `GET /audit-logs` |

## Run it locally

**Prerequisites:** Node 22 and a MongoDB **replica set** (a free Atlas M0 cluster works). Transactions need a replica set, so a plain local `mongod` will not.

```bash
git clone https://github.com/Siddhartha811/inventory-order-system.git
cd inventory-order-system

# API
cd server
cp .env.example .env        # then fill in MONGODB_URI and JWT_ACCESS_SECRET
npm install
npm run db:seed             # creates the first admin from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
npm run dev                 # http://localhost:5001

# Frontend (second terminal)
cd client
npm install
npm run dev                 # http://localhost:5173, proxies /api to the API
```

For realistic sample data (users, products, ~70 orders over 45 days) in a separate database:

```bash
cd server
MONGODB_DB_NAME=inventory_demo npm run db:seed:demo      # add -- --reset to rebuild
MONGODB_DB_NAME=inventory_demo npm run dev
```

### Environment variables (`server/.env`)

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Atlas connection string (replica set required) |
| `MONGODB_DB_NAME` | Optional: override the database name |
| `JWT_ACCESS_SECRET` | At least 32 characters; generate with `openssl rand -hex 32` |
| `NODE_ENV` | `development`, `production` or `test` |
| `PORT` | API port (default 5001) |
| `CLIENT_URL` | Allowed CORS origin |
| `TRUST_PROXY` | Number of reverse proxies in front of the API (production: 2) |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh token lifetime (default 7) |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Used by `npm run db:seed` |

## Testing

```bash
cd server
npm run typecheck    # source and tests
npm test             # integration suite
```

The tests start an in-memory MongoDB replica set, so no setup is needed. They cover authentication and token rotation, the role matrix across every endpoint, validation, transactional rollback, idempotent replay, and concurrency (duplicate requests, overselling, double cancellation, mixed parallel workloads).

CI (GitHub Actions) type-checks, runs the full suite and builds both apps on every push and pull request. Dependabot keeps dependencies current.

## Project structure

```
server/src/   config · models · schemas (Zod) · services (business logic) · controllers · routes · middleware · scripts
server/tests/ integration tests and helpers
client/src/   api · auth · components · pages · lib
```

## Known limitations

- A deactivated user's access token stays valid until it expires (up to 15 minutes); refresh is blocked immediately.
- Single warehouse and single currency.
- No email flows (password reset, notifications).
- The free hosting tier sleeps when idle.