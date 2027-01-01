# niramio · Hospital Management System

Modular monolith HMS built with **React 19 + Vite + Tailwind CSS v4**, **Express 5**, **Vercel Serverless Functions (`api/auth/*`)**, and **Neon PostgreSQL 18**.

---

## Prerequisites

- **Node.js `22.6+` (recommended `24.x`)** — required because the backend imports shared TypeScript contract files (`shared/contracts/`, `shared/rbac/`) directly.
- **`pnpm` `10+`**
- A local `.env` file in the **project root** (next to `package.json`) with:
  ```env
  DATABASE_URL=postgresql://<user>:<password>@<host>/<db>?sslmode=require
  HMS_SESSION_SECRET=<random-32+-char-secret>
  ```
  > Never commit `.env` or `docs/` to Git. If shared via chat/email, ensure the filename is exactly `.env` (not `.env.txt` or `env.txt`).

---

## Local Development Setup

```powershell
# 1. Install dependencies
pnpm install

# 2. Apply idempotent database migrations (001–005)
pnpm db:migrate

# 3. (Optional) Seed synthetic dev branches, roles, and sample data
pnpm db:seed:dev
```

Run **both** servers in two separate terminals:

```powershell
# Terminal 1 — Express API (http://localhost:3001)
pnpm server

# Terminal 2 — Vite Frontend (http://localhost:8443)
pnpm dev
```

Open **`http://localhost:8443/`**. Vite proxies all `/api/*` requests to `http://127.0.0.1:3001`.

---

## Verification Commands

```powershell
pnpm test               # Unit & contract tests
pnpm exec tsc --noEmit  # TypeScript check
pnpm build              # Production Vite build
```

---

## Branching & Remote

- Primary remote: **`hrx`** (`https://github.com/hrxtechsolutions/Hospital-Management-System.git`)
- Integration branch: **`develop`**
- Release branch: **`main`**

```powershell
git pull hrx main
```

---

## Troubleshooting Local Login

- **"Cannot reach login server":** Make sure **both** `pnpm server` and `pnpm dev` are running.
- **Backend crashes on import:** Check `node -v` — must be **Node 22.6+**.
- **DB connection timeout:** Check that your network/Wi-Fi does not block outbound PostgreSQL port `5432`.
- **Quick health check:** `curl.exe -s http://localhost:3001/api/v1/meta/health`
