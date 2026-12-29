# niramio HMS — Architecture, Stack Audit & Contracts

## 1. Repository & Stack Audit
| Layer | Technology | Version / Location |
| --- | --- | --- |
| Runtime | Node.js / pnpm | `v24.21.0` / `pnpm 10.15.0` |
| Frontend | React + TypeScript + Vite | React `19.2`, TS `5.9`, Vite `8.1` |
| Styling | Tailwind CSS v4 | `@tailwindcss/vite` (`src/index.css`) |
| Backend API | Express 5 + `pg` + SSE | `server/index.mjs` (`http://localhost:3001`) |
| Database | Neon Postgres (Realtime) | Project `carepoint-hms` (`rough-wildflower-40260786`, PG 18) |
| Migrations | Versioned SQL + runner | `db/migrations/*.sql` + `scripts/migrate.mjs` |
| Tests | Node Test Runner | `node --test tests/*.mjs` |
| Primary Remote | GitHub (`hrx`) | `https://github.com/hrxtechsolutions/Hospital-Management-System.git` |

## 2. Confirmed Local Setup
```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment (.env is gitignored)
#    DATABASE_URL=postgresql://...

# 3. Apply versioned migrations (safe to re-run)
pnpm db:migrate

# 4. Seed 195 departments, locations, roles & sample records
pnpm db:seed

# 5. Start API server and Vite frontend (in separate terminals)
pnpm server    # http://localhost:3001 (proxied via /api)
pnpm dev       # http://localhost:8443

# 6. Run automated QA checks
pnpm test
pnpm exec tsc --noEmit
pnpm build
```

## 3. Database & Migration Approach
- Every schema change lives in a numbered, ordered SQL file under `db/migrations/` (starting with `001_initial_schema.sql`).
- `scripts/migrate.mjs` creates a `schema_migrations` tracking table, runs each unapplied `.sql` file inside a Postgres transaction (`BEGIN` → execute → record filename → `COMMIT`), and skips already-applied files.
- **6-month (180-day) document retention:** `stored_files.expires_at` defaults to `CURRENT_DATE + INTERVAL '180 days'`, indexed by `idx_stored_files_expires_at`.

## 4. Shared ID Contracts (`src/contracts/ids.ts`)
| Entity | Prefix | Example |
| --- | --- | --- |
| User | `USR` | `USR-101`, `USR-QR-4821` |
| Patient | `PAT` | `PAT-101`, `PAT-QR-4821` |
| Doctor | `DOC` | `DOC-101` |
| Appointment | `APT` | `APT-4821` |
| Consultation | `CON` | `CON-101` |
| Nursing Vitals | `VIT` | `VIT-101` |
| Lab Order | `LAB` | `LAB-101` |
| Pharmacy | `RX` | `RX-101` |
| Admission / Bed | `ADM` | `ADM-101` |
| Billing / Receipt | `BIL` | `BIL-QR-4821` |
| Approval | `APR` | `APR-101`, `APR-QR-4821` |
| File | `FILE` | `FILE-1001` |
| Department | `DEPT` | `DEPT-001` .. `DEPT-195` |
| Location | `LOC` | `LOC-001` |

## 5. Access Contracts (`src/contracts/access.ts`)
- Single source of truth for **8 roles**, **13 locations**, **16 resources**, and **6 actions** (`read`, `create`, `update`, `delete`, `approve`, `export`).
- `canAccess(role, resource, action)` guards feature visibility and future server-side RBAC middleware.
- `canAccessLocation(role, location)` enforces role-based login location selection (e.g., `Lab` → `Central Laboratory` / `Diagnostic Sample Desk`; `Patient` → `Patient Portal`).
- **Key prototype rules preserved:**
  - `Admin` has full oversight across modules and does not see the `QR Booking` self-service tile.
  - `Doctor`, `Lab`, `Pharmacy`, and `Cashier` hold `approve` rights on `approvals`.
  - `Patient` is restricted to `appointments`, `lab`, `billing`, and `qr_booking`.

## 6. Recommended Next Production Steps
1. Wire `canAccess()` and `canAccessLocation()` into Express middleware on every `/api/*` endpoint.
2. Replace SHA-256 demo password hashing with `bcrypt`/`argon2` and signed `HttpOnly` sessions.
3. Move file binaries out of `stored_files.content_base64` into private object storage (S3/R2/SeaweedFS).
4. Schedule the 6-month `stored_files` purge with `pg-boss` or cron.
