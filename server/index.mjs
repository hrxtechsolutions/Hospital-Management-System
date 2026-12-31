import "dotenv/config";
import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import pg from "pg";
import { createD5Router } from "./d5-routes.mjs";
import { createD501Router } from "./d5-01-routes.mjs";
import { createD2Router } from "./d2-patient-opd.mjs";
import { requestIdMiddleware, sendSuccess, sendError, errorHandler } from "./core/http.mjs";
import { createEventEnvelope } from "./core/events.mjs";
import { createRouteRegistry } from "./core/route-registry.mjs";
import {
  hashPasswordScrypt,
  verifyPassword,
  signSessionToken as signToken,
  verifySessionToken as verifyToken,
} from "./core/auth.mjs";
import { attachSession, requireAuth, requirePermission } from "./core/rbac-middleware.mjs";
import { runOutboxRelayOnce, startOutboxRelay } from "./core/outbox-relay.mjs";
import { ENTITY_OWNERSHIP, DOMAINS } from "../shared/contracts/ownership.ts";

const { Pool } = pg;
const app = express();
const PORT = Number(process.env.API_PORT || 3001);

app.use(cors());
app.use(requestIdMiddleware);
app.use(express.json({ limit: "12mb" }));
app.use(attachSession(verifySessionToken));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

pool.on("error", (err) => {
  console.error("PG pool idle error (handled):", err.message);
});

const SESSION_SECRET = process.env.HMS_SESSION_SECRET || "niramio-dev-session-secret-change-in-prod";
if (process.env.NODE_ENV === "production" && !process.env.HMS_SESSION_SECRET) {
  console.warn("WARNING: HMS_SESSION_SECRET is not set in production environment.");
}

function signSessionToken(payload) {
  return signToken(payload, SESSION_SECRET);
}

export function verifySessionToken(cookieHeader) {
  return verifyToken(cookieHeader, SESSION_SECRET);
}

// Simple SSE hub for real-time updates across connected browser tabs
const sseClients = new Set();
function broadcast(event, payload = {}) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
    }
  }
}

// Emits a frozen v1.0 EventEnvelope on the `domain-event` SSE channel
function broadcastDomainEvent(options) {
  const envelope = createEventEnvelope(options);
  broadcast("domain-event", envelope);
  return envelope;
}

// Mount D2 Patient, MRN, OPD Queue, Encounters & Portal routes after pool/broadcast init
app.use("/api", createD2Router(pool, broadcast));

function hashPassword(pw) {
  return hashPasswordScrypt(pw);
}

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`event: connected\ndata: {"ok":true}\n\n`);
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

app.get("/api/health", async (_req, res) => {
  try {
    const counts = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM departments) AS departments,
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM patients) AS patients,
        (SELECT COUNT(*)::int FROM approvals) AS approvals,
        (SELECT COUNT(*)::int FROM stored_files) AS files
    `);
    res.json({ ok: true, database: "neon-postgres", counts: counts.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Auto-delete expired files (> 180 days) and return live bootstrap payload
app.get("/api/bootstrap", async (_req, res) => {
  try {
    const expired = await pool.query(
      `DELETE FROM stored_files WHERE expires_at <= CURRENT_DATE RETURNING id, name`,
    );
    if (expired.rowCount > 0) {
      await pool.query(
        `INSERT INTO activity_logs (role, event) VALUES ($1, $2)`,
        ["System", `Auto-deleted ${expired.rowCount} expired file(s) older than 6 months`],
      );
    }

    const [departments, approvals, files, users, patients, doctors, appointments, billing, activity] =
      await Promise.all([
        pool.query(`SELECT id, code, name, category_id, category_name, workflow, records, module_link, status FROM departments ORDER BY id`),
        pool.query(`SELECT id, title, details, requested_by AS "requestedBy", approver, auto_next_step AS "autoNextStep", status, updated_at AS "updatedAt" FROM approvals ORDER BY created_at DESC`),
        pool.query(`SELECT id, name, category, size_label AS "sizeLabel", uploaded_by AS "uploadedBy", location, to_char(uploaded_at, 'YYYY-MM-DD') AS "uploadedAt", to_char(expires_at, 'YYYY-MM-DD') AS "expiresAt", (content_base64 IS NOT NULL) AS "hasContent" FROM stored_files ORDER BY uploaded_at DESC`),
        pool.query(`SELECT id, name, email, role, status FROM users ORDER BY id`),
        pool.query(`SELECT id, name, email, phone, dob, blood, allergies, conditions, emergency, insurance, address, status FROM patients ORDER BY id`),
        pool.query(`SELECT id, name, specialty, days, start_time AS "start", end_time AS "end", status FROM doctors ORDER BY id`),
        pool.query(`SELECT id, name, patient_id AS patient, doctor_id AS doctor, location, visit_date AS date, visit_time AS time, status FROM appointments ORDER BY created_at DESC`),
        pool.query(`SELECT id, name, kind, patient_id AS patient, total_cents AS total, paid_cents AS paid, amount_cents AS amount, method, bill_ref AS bill, items, record_date AS date, status FROM billing_records ORDER BY created_at DESC`),
        pool.query(`SELECT id, role, event, to_char(logged_at AT TIME ZONE 'Asia/Kolkata', 'Mon DD, HH24:MI') AS time FROM activity_logs ORDER BY logged_at DESC LIMIT 80`),
      ]);

    res.json({
      ok: true,
      autoDeleted: expired.rows,
      departments: departments.rows,
      approvals: approvals.rows,
      files: files.rows,
      users: users.rows,
      patients: patients.rows,
      doctors: doctors.rows,
      appointments: appointments.rows,
      billing: billing.rows,
      activity: activity.rows,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Toggle department status (Active / Paused)
app.patch("/api/departments/:id/status", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body;
    const result = await pool.query(
      `UPDATE departments SET status = $1 WHERE id = $2 RETURNING id, code, name, status`,
      [status, id],
    );
    if (!result.rowCount) return res.status(404).json({ ok: false, error: "Department not found" });
    await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
      req.body.role || "Admin",
      `${result.rows[0].code} ${result.rows[0].name} · ${status}`,
    ]);
    broadcast("update", { resource: "departments", id });
    res.json({ ok: true, department: result.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Approvals CRUD
app.post("/api/approvals", async (req, res) => {
  try {
    const { id, title, details, requestedBy, approver, autoNextStep, updatedAt } = req.body;
    await pool.query(
      `INSERT INTO approvals (id, title, details, requested_by, approver, auto_next_step, status, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'Waiting',$7)`,
      [id, title, details, requestedBy, approver, autoNextStep, updatedAt],
    );
    await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
      requestedBy,
      `Requested approval · ${title}`,
    ]);
    broadcast("update", { resource: "approvals", id });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.patch("/api/approvals/:id", async (req, res) => {
  try {
    const { status, updatedAt, role, title } = req.body;
    await pool.query(
      `UPDATE approvals SET status = $1, updated_at = $2 WHERE id = $3`,
      [status, updatedAt, req.params.id],
    );
    await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
      role || "Admin",
      `${status} ${req.params.id}${title ? ` · ${title}` : ""}`,
    ]);
    broadcast("update", { resource: "approvals", id: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Files upload, download, delete & 6-month cleanup
app.post("/api/files", async (req, res) => {
  try {
    const { id, name, category, sizeLabel, uploadedBy, location, contentBase64, mimeType } = req.body;
    const inserted = await pool.query(
      `INSERT INTO stored_files (id, name, category, size_label, uploaded_by, location, uploaded_at, expires_at, content_base64, mime_type)
       VALUES ($1,$2,$3,$4,$5,$6, CURRENT_DATE, CURRENT_DATE + 180, $7, $8)
       RETURNING id, name, category, size_label AS "sizeLabel", uploaded_by AS "uploadedBy", location, to_char(uploaded_at, 'YYYY-MM-DD') AS "uploadedAt", to_char(expires_at, 'YYYY-MM-DD') AS "expiresAt"`,
      [id, name, category, sizeLabel, uploadedBy, location || null, contentBase64 || null, mimeType || null],
    );
    await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
      uploadedBy,
      `Uploaded file · ${name}`,
    ]);
    broadcast("update", { resource: "files", id });
    res.json({ ok: true, file: inserted.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/files/:id/download", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT name, content_base64, mime_type FROM stored_files WHERE id = $1`,
      [req.params.id],
    );
    if (!result.rowCount || !result.rows[0].content_base64) {
      return res.status(404).json({ ok: false, error: "File content not stored" });
    }
    const { name, content_base64, mime_type } = result.rows[0];
    const buf = Buffer.from(content_base64, "base64");
    res.setHeader("Content-Type", mime_type || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.send(buf);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete("/api/files/:id", async (req, res) => {
  try {
    const removed = await pool.query(
      `DELETE FROM stored_files WHERE id = $1 RETURNING name`,
      [req.params.id],
    );
    if (removed.rowCount) {
      await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
        req.query.role || "Admin",
        `Deleted file · ${removed.rows[0].name}`,
      ]);
      broadcast("update", { resource: "files", id: req.params.id });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/files/cleanup", async (_req, res) => {
  try {
    const removed = await pool.query(
      `DELETE FROM stored_files WHERE expires_at <= CURRENT_DATE RETURNING id, name`,
    );
    if (removed.rowCount) {
      await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
        "System",
        `Auto-deleted ${removed.rowCount} expired file(s) (> 6 months)`,
      ]);
      broadcast("update", { resource: "files" });
    }
    res.json({ ok: true, deleted: removed.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Atomic QR Booking: creates Patient + User Login + Appointment + Bill
app.post("/api/qr-bookings", async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body;
    const suffix = b.bookingId.slice(-4);
    const patientId = `PAT-QR-${suffix}`;
    const userId = `USR-QR-${suffix}`;
    const billId = `BIL-QR-${suffix}`;
    await client.query("BEGIN");

    await client.query(
      `INSERT INTO patients (id, name, email, phone, dob, blood, allergies, emergency, address, status)
       VALUES ($1,$2,$3,$4,'1995-01-01','Unknown',$5,$3,$6,'Active')`,
      [patientId, b.patientName, b.loginEmail, b.phone, b.notes || "None reported", b.location],
    );
    await client.query(
      `INSERT INTO users (id, name, email, role, password_hash, status)
       VALUES ($1,$2,$3,'Patient',$4,'Active')`,
      [userId, b.patientName, b.loginEmail, hashPassword(b.loginPassword)],
    );
    await client.query(
      `INSERT INTO appointments (id, name, patient_id, doctor_id, location, visit_date, visit_time, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Confirmed')`,
      [b.bookingId, b.reason, patientId, b.doctorId, b.location, b.date, b.time],
    );
    await client.query(
      `INSERT INTO billing_records (id, name, kind, patient_id, total_cents, paid_cents, items, record_date, status)
       VALUES ($1,$2,'Bill',$3,$4,$5,$6,$7,$8)`,
      [
        billId,
        `QR Consultation · ${b.doctorName}`,
        patientId,
        b.fee * 100,
        b.paymentStatus === "Paid" ? b.fee * 100 : 0,
        `Consultation (${b.reason}) — ${b.fee}`,
        b.date,
        b.paymentStatus === "Paid" ? "Paid" : "Pending",
      ],
    );
    await client.query(
      `INSERT INTO activity_logs (role, event) VALUES ($1, $2)`,
      ["System", `QR Appointment booked · ${b.bookingId} (${b.patientName}) · Login: ${b.loginEmail}`],
    );

    await client.query("COMMIT");
    broadcast("update", { resource: "qr-bookings", id: b.bookingId });
    res.json({ ok: true, patientId, userId, billId });
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

app.post("/api/activity", async (req, res) => {
  try {
    const { role, event } = req.body;
    await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [role, event]);
    broadcast("update", { resource: "activity" });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Modular API v1 Route Registry (additive — legacy /api/* endpoints remain unchanged)
const registry = createRouteRegistry();

registry.register(
  {
    id: "platform-meta",
    name: "Platform Metadata & Contract Registry",
    owner: "D1",
    version: "1.0.0",
    basePath: "/api/v1/meta",
    ownedTables: ["schema_migrations", "users", "locations", "activity_logs"],
    emittedEvents: ["platform.activity.logged"],
    dependencies: [],
    routes: [
      { method: "GET", path: "/health", summary: "API v1 health check (standard envelope)" },
      { method: "GET", path: "/routes", summary: "Registered modular route manifest" },
      { method: "GET", path: "/ownership", summary: "Frozen D1-D5 entity ownership matrix" },
    ],
  },
  (router) => {
    router.get("/health", async (_req, res) => {
      try {
        const result = await pool.query(`SELECT 1 AS alive`);
        return sendSuccess(res, { status: "healthy", database: "neon-postgres", alive: result.rows[0].alive === 1 });
      } catch (err) {
        return sendError(res, "SERVICE_UNAVAILABLE", err.message);
      }
    });

    router.get("/routes", (_req, res) => {
      return sendSuccess(res, registry.getManifest());
    });

    router.get("/ownership", (_req, res) => {
      return sendSuccess(res, { domains: DOMAINS, tables: ENTITY_OWNERSHIP });
    });

    router.get("/rbac-check", requireAuth(), (req, res) => {
      return sendSuccess(res, { authenticated: true, user: req.auth });
    });

    router.post(
      "/outbox/relay",
      requirePermission("audit_logs", "read"),
      async (_req, res) => {
        try {
          const stats = await runOutboxRelayOnce(pool, {
            onEvent: async (envelope) => {
              broadcast("domain-event", envelope);
            },
          });
          return sendSuccess(res, stats);
        } catch (err) {
          return sendError(res, "INTERNAL_ERROR", err.message);
        }
      },
    );
  },
);

registry.mount(app);

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ ok: false, error: "Email and password are required." });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const plainPassword = String(password);
  try {
    const userRes = await pool.query(
      `SELECT id, name, email, role, password_hash, status FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [cleanEmail],
    );
    if (userRes.rowCount === 0) {
      return res.status(401).json({ ok: false, error: "Invalid email or password." });
    }
    const u = userRes.rows[0];
    if (u.status === "Locked" || u.status === "Inactive") {
      return res.status(403).json({ ok: false, error: "This account is locked. Contact your administrator." });
    }
    const check = verifyPassword(plainPassword, u.password_hash);
    if (!check.valid) {
      return res.status(401).json({ ok: false, error: "Invalid email or password." });
    }
    // Transparently upgrade legacy SHA-256 demo hashes to salted scrypt
    if (check.needsRehash) {
      const upgradedHash = hashPasswordScrypt(plainPassword);
      await pool.query(`UPDATE users SET password_hash = $1, updated_at = NOW(), updated_by = 'auth-upgrade' WHERE id = $2`, [
        upgradedHash,
        u.id,
      ]);
    }
    const csrfToken = crypto.randomBytes(24).toString("hex");
    const token = signSessionToken({
      userId: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      csrf: csrfToken,
      iat: Date.now(),
      exp: Date.now() + 8 * 3600 * 1000,
    });
    const secureFlag = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader("Set-Cookie", [
      `hms_session=${token}; HttpOnly; Path=/; SameSite=Lax${secureFlag}`,
      `hms_csrf=${csrfToken}; Path=/; SameSite=Lax${secureFlag}`,
    ]);
    await pool.query(
      `INSERT INTO activity_logs (role, event) VALUES ($1, $2)`,
      [u.role, `Signed in · ${u.email}`],
    );
    res.json({
      ok: true,
      role: u.role,
      user: { id: u.id, name: u.name, email: u.email, role: u.role },
      csrfToken,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/auth/me", (req, res) => {
  const session = verifySessionToken(req.headers.cookie);
  if (!session) {
    return res.status(401).json({ ok: false, error: "Not authenticated." });
  }
  return res.json({
    ok: true,
    user: {
      id: session.userId,
      name: session.name,
      email: session.email,
      role: session.role,
    },
  });
});

app.post("/api/auth/logout", (_req, res) => {
  res.setHeader("Set-Cookie", [
    "hms_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax",
    "hms_csrf=; Path=/; Max-Age=0; SameSite=Lax",
  ]);
  res.json({ ok: true });
});

app.use("/api/d5", createD5Router(pool, broadcast, verifySessionToken));
app.use("/api/d5/v1", createD501Router(pool, verifySessionToken));

app.use(errorHandler);

app.listen(PORT, () => {
  startOutboxRelay(pool, {
    intervalMs: 15_000,
    onEvent: async (envelope) => {
      broadcast("domain-event", envelope);
    },
  });
  console.log(`CarePoint Neon API running on http://localhost:${PORT}`);
});
