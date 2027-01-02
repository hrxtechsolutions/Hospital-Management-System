import "dotenv/config";
import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import pg from "pg";
import { createD5Router } from "./d5-routes.mjs";
import { createD501Router } from "./d5-01-routes.mjs";
import { createD503Router } from "./d5-03-routes.mjs";
import { createD504Router } from "./d5-04-routes.mjs";
import { createD2Router } from "./d2-patient-opd.mjs";
import { createD3Router } from "./d3-clinical-ipd.mjs";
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
import { createRateLimiter } from "./core/rate-limit.mjs";
import {
  PRIVILEGED_MFA_ROLES,
  generateTotpSecret,
  verifyTotpCode,
  buildOtpAuthUri,
  generateBackupCodes,
  hashBackupCode,
} from "./core/mfa.mjs";
import {
  getAvailableRoles,
  recordAuthAudit,
  recordFailedLogin,
  clearFailedLogins,
  createDbSession,
  validateDbSession,
  revokeDbSession,
  revokeAllUserSessions,
  switchSessionActiveRole,
  issuePasswordResetToken,
  consumePasswordResetToken,
  getClientMeta,
} from "./core/session-service.mjs";
import {
  createStaffCandidate,
  createDepartmentRecord,
  updateUserStatus,
  updateUserRole,
} from "./core/onboarding-service.mjs";
import {
  loadActorScope,
  hasActiveEmergencyAccess,
  evaluateScopedRequest,
  grantEmergencyAccess,
  reviewEmergencyAccess,
  canReceiveScopedEvent,
} from "./core/scope-guard.mjs";
import {
  ADMIN_TIER_RIGHTS,
  evaluateGovernanceAction,
  upsertVersionedSetting,
  createFacilityOverride,
  proposeServiceCatalogueItem,
  approveServiceCatalogueItem,
  getLocationHierarchy,
} from "./core/governance-service.mjs";
import {
  createRequisition,
  approveRequisition,
  createVacancy,
  addApplicant,
  recordInterview,
  createOffer,
  approveOfferAndHire,
  toggleOnboardingChecklistItem,
  separateEmployee,
} from "./core/hr-service.mjs";
import {
  addEmployeeCredential,
  verifyEmployeeCredential,
  grantClinicalPrivilege,
  evaluateClinicalActionAuthorization,
  scanAndCreateExpiryReviewTasks,
  issueAppointmentLetter,
} from "./core/credential-service.mjs";
import {
  createShiftRoster,
  publishRosterAvailability,
  recordAttendance,
  requestShiftSwap,
  approveShiftSwap,
} from "./core/roster-service.mjs";
import {
  getOrInitLeaveBalances,
  submitLeaveRequest,
  approveLeaveRequest,
  submitAttendanceCorrection,
  approveAttendanceCorrection,
  upsertSalaryStructure,
  generateVersionedPayrollInput,
} from "./core/leave-payroll-service.mjs";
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

// Scoped SSE hub for real-time updates across connected browser tabs
const sseClients = new Set(); // stores { res, actorScope }
function broadcast(event, payload = {}) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    if (event === "domain-event" && client.actorScope) {
      if (!canReceiveScopedEvent(client.actorScope, payload)) continue;
    }
    try {
      client.res.write(data);
    } catch {
      sseClients.delete(client);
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
// Mount D3 Clinical & IPD routes (Emergency, Admissions, Beds, Nursing, OT, ICU, Discharge)
app.use("/api", createD3Router(pool, broadcast));

function hashPassword(pw) {
  return hashPasswordScrypt(pw);
}

app.get("/api/events", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`event: connected\ndata: {"ok":true}\n\n`);

  let actorScope = null;
  try {
    const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
    if (session) {
      actorScope = await loadActorScope(pool, session.userId, session.role);
    }
  } catch {
    // Keep anonymous legacy update channel non-crashing; domain-event remains filtered.
  }

  const client = { res, actorScope };
  sseClients.add(client);
  req.on("close", () => sseClients.delete(client));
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

const authRateLimiter = createRateLimiter({ windowMs: 60_000, max: 15 });

function authCookieHeaders(token, csrfToken) {
  const secureFlag = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return [
    `hms_session=${token}; HttpOnly; Path=/; SameSite=Lax${secureFlag}`,
    `hms_csrf=${csrfToken}; Path=/; SameSite=Lax${secureFlag}`,
  ];
}

app.post("/api/auth/login", authRateLimiter.middleware, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return sendError(res, "VALIDATION_ERROR", "Email and password are required.");
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const plainPassword = String(password);
  try {
    const userRes = await pool.query(
      `SELECT id, name, email, role, password_hash, status,
              failed_login_attempts, locked_until, token_version, mfa_enabled
       FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [cleanEmail],
    );
    if (userRes.rowCount === 0) {
      await recordAuthAudit(pool, {
        requestId: req.requestId,
        actorRole: "Anonymous",
        entityId: cleanEmail,
        action: "login_failed",
        metadata: { reason: "unknown_email" },
      });
      return sendError(res, "UNAUTHORIZED", "Invalid email or password.");
    }
    const u = userRes.rows[0];
    if (u.status === "Locked" || u.status === "Inactive") {
      return sendError(res, "FORBIDDEN", "This account is locked. Contact your administrator.");
    }
    if (u.locked_until && new Date(u.locked_until).getTime() > Date.now()) {
      const waitMin = Math.max(1, Math.ceil((new Date(u.locked_until).getTime() - Date.now()) / 60_000));
      return sendError(res, "FORBIDDEN", `Account temporarily locked due to failed logins. Try again in ${waitMin} minute(s).`);
    }

    const check = verifyPassword(plainPassword, u.password_hash);
    if (!check.valid) {
      const lockState = await recordFailedLogin(pool, u.id, u.failed_login_attempts);
      await recordAuthAudit(pool, {
        requestId: req.requestId,
        actorUserId: u.id,
        actorRole: u.role,
        entityId: u.id,
        action: lockState.locked ? "account_locked" : "login_failed",
        metadata: { attempts: lockState.attempts },
      });
      if (lockState.locked) {
        return sendError(res, "FORBIDDEN", `Too many failed attempts. Account locked for ${lockState.lockoutMinutes} minutes.`);
      }
      return sendError(res, "UNAUTHORIZED", "Invalid email or password.");
    }

    if (check.needsRehash) {
      const upgradedHash = hashPasswordScrypt(plainPassword);
      await pool.query(
        `UPDATE users SET password_hash = $1, updated_at = NOW(), updated_by = 'auth-upgrade' WHERE id = $2`,
        [upgradedHash, u.id],
      );
    }

    await clearFailedLogins(pool, u.id);

    // If MFA is enrolled for this user, issue a short-lived MFA challenge token
    if (u.mfa_enabled) {
      const mfaChallenge = signSessionToken(
        { kind: "mfa_challenge", userId: u.id, email: u.email, role: u.role, exp: Date.now() + 5 * 60_000 },
        SESSION_SECRET,
      );
      return res.status(200).json({
        ok: true,
        mfaRequired: true,
        mfaChallenge,
        role: u.role,
        email: u.email,
      });
    }

    const availableRoles = await getAvailableRoles(pool, u.id, u.role);
    const { token, csrfToken, sessionId } = await createDbSession(pool, {
      user: u,
      activeRole: u.role,
      availableRoles,
      secret: SESSION_SECRET,
      req,
    });

    res.setHeader("Set-Cookie", authCookieHeaders(token, csrfToken));
    await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
      u.role,
      `Signed in · ${u.email}`,
    ]);
    await recordAuthAudit(pool, {
      requestId: req.requestId,
      actorUserId: u.id,
      actorRole: u.role,
      entityId: u.id,
      action: "login_success",
      metadata: { sessionId, activeRole: u.role },
    });

    res.json({
      ok: true,
      role: u.role,
      availableRoles,
      user: { id: u.id, name: u.name, email: u.email, role: u.role, mfaEnabled: Boolean(u.mfa_enabled) },
      csrfToken,
    });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/auth/me", async (req, res) => {
  try {
    const decoded = verifySessionToken(req.headers.cookie);
    const session = await validateDbSession(pool, decoded);
    if (!session) {
      return sendError(res, "UNAUTHORIZED", "Not authenticated or session revoked.");
    }
    return res.json({
      ok: true,
      user: {
        id: session.userId,
        name: session.name,
        email: session.email,
        role: session.role,
        availableRoles: session.availableRoles,
        sessionId: session.sessionId,
        expiresAt: session.expiresAt,
      },
    });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/auth/logout", async (req, res) => {
  const decoded = verifySessionToken(req.headers.cookie);
  if (decoded?.sid) {
    await revokeDbSession(pool, decoded.sid, "logout").catch(() => {});
    await recordAuthAudit(pool, {
      requestId: req.requestId,
      actorUserId: decoded.userId,
      actorRole: decoded.role,
      entityId: decoded.userId,
      action: "logout",
      metadata: { sessionId: decoded.sid },
    });
  }
  res.setHeader("Set-Cookie", [
    "hms_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax",
    "hms_csrf=; Path=/; Max-Age=0; SameSite=Lax",
  ]);
  res.json({ ok: true });
});

app.post("/api/auth/active-role", async (req, res) => {
  try {
    const decoded = verifySessionToken(req.headers.cookie);
    const session = await validateDbSession(pool, decoded);
    if (!session) return sendError(res, "UNAUTHORIZED", "Authentication required.");

    const targetRole = String(req.body?.role || "").trim();
    if (!targetRole) return sendError(res, "VALIDATION_ERROR", "Target role is required.");

    const switched = await switchSessionActiveRole(pool, {
      sessionId: session.sessionId,
      userId: session.userId,
      targetRole,
      secret: SESSION_SECRET,
    });
    if (!switched.ok) {
      return sendError(res, switched.status === 403 ? "FORBIDDEN" : "NOT_FOUND", switched.error);
    }

    res.setHeader("Set-Cookie", authCookieHeaders(switched.token, switched.csrfToken));
    await recordAuthAudit(pool, {
      requestId: req.requestId,
      actorUserId: session.userId,
      actorRole: targetRole,
      entityId: session.userId,
      action: "active_role_switched",
      metadata: { from: session.role, to: targetRole, sessionId: session.sessionId },
    });
    return res.json({ ok: true, role: targetRole, availableRoles: session.availableRoles });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/auth/mfa/enroll", async (req, res) => {
  try {
    const decoded = verifySessionToken(req.headers.cookie);
    const session = await validateDbSession(pool, decoded);
    if (!session) return sendError(res, "UNAUTHORIZED", "Authentication required.");

    const secretBase32 = generateTotpSecret();
    const backupCodes = generateBackupCodes(6);
    const backupHashes = backupCodes.map(hashBackupCode);

    await pool.query(
      `INSERT INTO auth_mfa_secrets (user_id, secret_base32, backup_code_hashes, enrolled_at, verified_at, updated_at)
       VALUES ($1,$2,$3,NOW(),NULL,NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         secret_base32 = EXCLUDED.secret_base32,
         backup_code_hashes = EXCLUDED.backup_code_hashes,
         verified_at = NULL,
         updated_at = NOW()`,
      [session.userId, secretBase32, backupHashes],
    );

    const otpauthUri = buildOtpAuthUri({ secretBase32, email: session.email });
    return res.json({
      ok: true,
      secretBase32,
      otpauthUri,
      backupCodes,
      privilegedRole: PRIVILEGED_MFA_ROLES.has(session.role),
    });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/auth/mfa/verify", authRateLimiter.middleware, async (req, res) => {
  const { code, mfaChallenge } = req.body || {};
  if (!code) return sendError(res, "VALIDATION_ERROR", "6-digit verification code is required.");

  try {
    let userId = null;
    let isLoginFlow = false;

    if (mfaChallenge) {
      const challenge = verifySessionToken(`hms_session=${mfaChallenge}`);
      if (!challenge || challenge.kind !== "mfa_challenge") {
        return sendError(res, "UNAUTHORIZED", "Invalid or expired MFA challenge.");
      }
      userId = challenge.userId;
      isLoginFlow = true;
    } else {
      const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
      if (!session) return sendError(res, "UNAUTHORIZED", "Authentication required.");
      userId = session.userId;
    }

    const secRes = await pool.query(
      `SELECT secret_base32, backup_code_hashes FROM auth_mfa_secrets WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    if (secRes.rowCount === 0) return sendError(res, "NOT_FOUND", "MFA is not enrolled for this account.");

    const { secret_base32: secretBase32, backup_code_hashes: backupHashes } = secRes.rows[0];
    let verified = verifyTotpCode(secretBase32, code);
    let usedBackup = false;

    if (!verified && Array.isArray(backupHashes)) {
      const candidateHash = hashBackupCode(code);
      if (backupHashes.includes(candidateHash)) {
        verified = true;
        usedBackup = true;
        await pool.query(
          `UPDATE auth_mfa_secrets SET backup_code_hashes = array_remove(backup_code_hashes, $1), updated_at = NOW() WHERE user_id = $2`,
          [candidateHash, userId],
        );
      }
    }

    if (!verified) {
      await recordAuthAudit(pool, {
        requestId: req.requestId,
        actorUserId: userId,
        actorRole: "Anonymous",
        entityId: userId,
        action: "mfa_failed",
      });
      return sendError(res, "UNAUTHORIZED", "Invalid MFA verification code.");
    }

    await pool.query(`UPDATE auth_mfa_secrets SET verified_at = NOW(), updated_at = NOW() WHERE user_id = $1`, [userId]);
    await pool.query(`UPDATE users SET mfa_enabled = TRUE, updated_at = NOW() WHERE id = $1`, [userId]);

    if (!isLoginFlow) {
      return res.json({ ok: true, mfaEnabled: true, usedBackup });
    }

    const userRes = await pool.query(`SELECT id, name, email, role, token_version FROM users WHERE id = $1 LIMIT 1`, [userId]);
    const u = userRes.rows[0];
    const availableRoles = await getAvailableRoles(pool, u.id, u.role);
    const { token, csrfToken, sessionId } = await createDbSession(pool, {
      user: u,
      activeRole: u.role,
      availableRoles,
      secret: SESSION_SECRET,
      req,
    });
    res.setHeader("Set-Cookie", authCookieHeaders(token, csrfToken));
    await recordAuthAudit(pool, {
      requestId: req.requestId,
      actorUserId: u.id,
      actorRole: u.role,
      entityId: u.id,
      action: "mfa_login_success",
      metadata: { sessionId, usedBackup },
    });
    return res.json({
      ok: true,
      role: u.role,
      availableRoles,
      user: { id: u.id, name: u.name, email: u.email, role: u.role, mfaEnabled: true },
      csrfToken,
    });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/auth/password-reset/request", authRateLimiter.middleware, async (req, res) => {
  const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
  if (!cleanEmail) return sendError(res, "VALIDATION_ERROR", "Email is required.");

  try {
    const userRes = await pool.query(`SELECT id, role FROM users WHERE LOWER(email) = $1 LIMIT 1`, [cleanEmail]);
    let devResetToken = undefined;
    if (userRes.rowCount > 0) {
      const u = userRes.rows[0];
      const { ip } = getClientMeta(req);
      const { rawToken } = await issuePasswordResetToken(pool, { userId: u.id, ip });
      await recordAuthAudit(pool, {
        requestId: req.requestId,
        actorUserId: u.id,
        actorRole: u.role,
        entityId: u.id,
        action: "password_reset_requested",
      });
      if (process.env.NODE_ENV !== "production") {
        devResetToken = rawToken;
      }
    }
    return res.json({
      ok: true,
      message: "If an account exists for that email, a password reset link has been generated.",
      ...(devResetToken ? { devResetToken } : {}),
    });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/auth/password-reset/confirm", authRateLimiter.middleware, async (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword || String(newPassword).length < 8) {
    return sendError(res, "VALIDATION_ERROR", "Valid token and new password (min 8 characters) are required.");
  }
  try {
    const newHash = hashPasswordScrypt(String(newPassword));
    const result = await consumePasswordResetToken(pool, String(token), newHash);
    if (!result.ok) {
      return sendError(res, "VALIDATION_ERROR", result.error);
    }
    await recordAuthAudit(pool, {
      requestId: req.requestId,
      actorUserId: result.userId,
      actorRole: "System",
      entityId: result.userId,
      action: "password_reset_completed",
      metadata: { sessionsRevoked: true },
    });
    return res.json({ ok: true, message: "Password updated and all previous sessions revoked." });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post(
  "/api/v1/platform/users/:id/revoke-sessions",
  requirePermission("users", "update"),
  async (req, res) => {
    try {
      const targetUserId = req.params.id;
      const count = await revokeAllUserSessions(pool, targetUserId, "admin_revoke", true);
      await recordAuthAudit(pool, {
        requestId: req.requestId,
        actorUserId: req.auth?.userId,
        actorRole: req.auth?.role,
        entityId: targetUserId,
        action: "sessions_revoked",
        metadata: { count },
      });
      return sendSuccess(res, { userId: targetUserId, revokedSessions: count });
    } catch (err) {
      return sendError(res, "INTERNAL_ERROR", err.message);
    }
  },
);

app.post(
  "/api/v1/platform/staff",
  requirePermission("users", "create"),
  async (req, res) => {
    try {
      const result = await createStaffCandidate(pool, {
        ...req.body,
        actorUserId: req.auth?.userId || "system",
        actorRole: req.auth?.role || "Admin",
        requestId: req.requestId,
      });
      if (!result.ok) return sendError(res, result.code, result.error);
      broadcast("update", { resource: "users", id: result.data.userId });
      return sendSuccess(res, result.data, 201);
    } catch (err) {
      return sendError(res, "INTERNAL_ERROR", err.message);
    }
  },
);

app.post(
  "/api/v1/platform/departments",
  requirePermission("departments", "create"),
  async (req, res) => {
    try {
      const result = await createDepartmentRecord(pool, {
        ...req.body,
        actorUserId: req.auth?.userId || "system",
        actorRole: req.auth?.role || "Admin",
        requestId: req.requestId,
      });
      if (!result.ok) return sendError(res, result.code, result.error);
      broadcast("update", { resource: "departments", id: result.data.id });
      return sendSuccess(res, result.data, 201);
    } catch (err) {
      return sendError(res, "INTERNAL_ERROR", err.message);
    }
  },
);

app.patch(
  "/api/v1/platform/users/:id/status",
  requirePermission("users", "update"),
  async (req, res) => {
    try {
      const result = await updateUserStatus(pool, {
        userId: req.params.id,
        status: req.body?.status,
        actorUserId: req.auth?.userId || "system",
        actorRole: req.auth?.role || "Admin",
        requestId: req.requestId,
      });
      if (!result.ok) return sendError(res, result.code, result.error);
      return sendSuccess(res, result.data);
    } catch (err) {
      return sendError(res, "INTERNAL_ERROR", err.message);
    }
  },
);

app.patch(
  "/api/v1/platform/users/:id/role",
  requirePermission("users", "update"),
  async (req, res) => {
    try {
      const result = await updateUserRole(pool, {
        userId: req.params.id,
        role: req.body?.role,
        actorUserId: req.auth?.userId || "system",
        actorRole: req.auth?.role || "Admin",
        requestId: req.requestId,
      });
      if (!result.ok) return sendError(res, result.code, result.error);
      return sendSuccess(res, result.data);
    } catch (err) {
      return sendError(res, "INTERNAL_ERROR", err.message);
    }
  },
);

// D1-04: Reason/time-limited audited emergency break-glass access & review
app.post("/api/v1/platform/emergency-access/grant", requireAuth(), async (req, res) => {
  try {
    const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
    if (!session) return sendError(res, "UNAUTHORIZED", "Active DB session required.");
    const result = await grantEmergencyAccess(pool, {
      userId: session.userId,
      userRole: session.role,
      patientId: req.body?.patientId,
      branchId: req.body?.branchId || "BRN-001",
      reason: req.body?.reason,
      durationMinutes: req.body?.durationMinutes,
      requestId: req.requestId,
    });
    if (!result.ok) return sendError(res, result.code, result.error);
    return sendSuccess(res, result.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get(
  "/api/v1/platform/emergency-access/review-queue",
  requirePermission("audit_logs", "read"),
  async (_req, res) => {
    try {
      const rows = await pool.query(
        `SELECT id, user_id AS "userId", user_role AS "userRole", patient_id AS "patientId",
                branch_id AS "branchId", reason, granted_at AS "grantedAt", expires_at AS "expiresAt",
                revoked_at AS "revokedAt", reviewed_by AS "reviewedBy", review_status AS "reviewStatus",
                review_notes AS "reviewNotes"
         FROM emergency_access_grants
         ORDER BY granted_at DESC
         LIMIT 100`,
      );
      return sendSuccess(res, { grants: rows.rows });
    } catch (err) {
      return sendError(res, "INTERNAL_ERROR", err.message);
    }
  },
);

app.post(
  "/api/v1/platform/emergency-access/:id/review",
  requirePermission("audit_logs", "read"),
  async (req, res) => {
    try {
      const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
      if (!session) return sendError(res, "UNAUTHORIZED", "Active DB session required.");
      const result = await reviewEmergencyAccess(pool, {
        grantId: req.params.id,
        reviewerUserId: session.userId,
        reviewerRole: session.role,
        reviewStatus: req.body?.reviewStatus,
        reviewNotes: req.body?.reviewNotes,
        requestId: req.requestId,
      });
      if (!result.ok) return sendError(res, result.code, result.error);
      return sendSuccess(res, result.data);
    } catch (err) {
      return sendError(res, "INTERNAL_ERROR", err.message);
    }
  },
);

app.post("/api/v1/platform/scope/check", requireAuth(), async (req, res) => {
  try {
    const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
    if (!session) return sendError(res, "UNAUTHORIZED", "Active DB session required.");
    const { resource, action = "read", target = {} } = req.body || {};
    if (!resource) return sendError(res, "VALIDATION_ERROR", "resource is required.");

    const actorScope = await loadActorScope(pool, session.userId, session.role);
    const emergencyGrant = target.patientId
      ? await hasActiveEmergencyAccess(pool, {
          userId: session.userId,
          patientId: target.patientId,
          branchId: target.branchId || null,
        })
      : null;

    const decision = evaluateScopedRequest({ actorScope, resource, action, target, emergencyGrant });
    if (!decision.allowed) {
      await recordAuthAudit(pool, {
        requestId: req.requestId,
        actorUserId: session.userId,
        actorRole: session.role,
        entityId: String(target.patientId || resource),
        action: "scope_access_denied",
        metadata: { resource, requestedAction: action, branchId: target.branchId || null, reason: decision.reason },
      });
      return sendError(res, "FORBIDDEN", decision.reason, { resource, action });
    }
    return sendSuccess(res, decision);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

// D1-05: Organizations, Hospitals/Branches FK Hierarchy, Access Policy Overrides,
// Versioned Settings & Service Catalogue Governance
app.get("/api/v1/platform/governance/hierarchy", requireAuth(), async (req, res) => {
  try {
    const branchId = req.query.branchId ? String(req.query.branchId) : null;
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
    const hierarchy = await getLocationHierarchy(pool, { branchId, departmentId });
    return sendSuccess(res, hierarchy);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/governance/role-matrix", requireAuth(), (_req, res) => {
  return sendSuccess(res, { tiers: ADMIN_TIER_RIGHTS });
});

app.post("/api/v1/platform/governance/settings", requireAuth(), async (req, res) => {
  try {
    const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
    if (!session) return sendError(res, "UNAUTHORIZED", "Active DB session required.");
    const { scopeType, scopeId, settingKey, settingValue, changeReason } = req.body || {};
    const action = scopeType === "platform" ? "platform_setting" : "hospital_setting";
    const actorScope = await loadActorScope(pool, session.userId, session.role);
    const gov = evaluateGovernanceAction({
      actorRole: session.role,
      actorBranchIds: actorScope.branchIds,
      actorDepartmentIds: actorScope.departmentIds,
      action,
      target: { departmentId: scopeType === "department" ? Number(scopeId) : null },
    });
    if (!gov.allowed) return sendError(res, "FORBIDDEN", gov.reason);

    const result = await upsertVersionedSetting(pool, {
      scopeType,
      scopeId,
      settingKey,
      settingValue,
      changeReason,
      actorUserId: session.userId,
      actorRole: session.role,
      requestId: req.requestId,
    });
    if (!result.ok) return sendError(res, result.code, result.error);
    return sendSuccess(res, result.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/governance/settings/:key/history", requireAuth(), async (req, res) => {
  try {
    const rows = await pool.query(
      `SELECT id, scope_type AS "scopeType", scope_id AS "scopeId", setting_key AS "settingKey",
              setting_value AS "settingValue", version, is_active AS "isActive",
              change_reason AS "changeReason", updated_by AS "updatedBy", created_at AS "createdAt"
       FROM versioned_settings
       WHERE setting_key = $1
       ORDER BY version DESC
       LIMIT 50`,
      [req.params.key],
    );
    return sendSuccess(res, { key: req.params.key, versions: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/governance/overrides", requireAuth(), async (req, res) => {
  try {
    const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
    if (!session) return sendError(res, "UNAUTHORIZED", "Active DB session required.");
    const actorScope = await loadActorScope(pool, session.userId, session.role);
    const gov = evaluateGovernanceAction({
      actorRole: session.role,
      actorBranchIds: actorScope.branchIds,
      actorDepartmentIds: actorScope.departmentIds,
      action: "facility_override",
      target: { branchId: req.body?.branchId || null, departmentId: req.body?.departmentId || null },
    });
    if (!gov.allowed) return sendError(res, "FORBIDDEN", gov.reason);

    const result = await createFacilityOverride(pool, {
      ...req.body,
      actorUserId: session.userId,
      actorRole: session.role,
      requestId: req.requestId,
    });
    if (!result.ok) return sendError(res, result.code, result.error);
    return sendSuccess(res, result.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/governance/catalogue", requireAuth(), async (req, res) => {
  try {
    const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
    if (!session) return sendError(res, "UNAUTHORIZED", "Active DB session required.");
    const result = await proposeServiceCatalogueItem(pool, {
      ...req.body,
      actorUserId: session.userId,
      actorRole: session.role,
      requestId: req.requestId,
    });
    if (!result.ok) return sendError(res, result.code, result.error);
    return sendSuccess(res, result.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/governance/catalogue/:id/approve", requireAuth(), async (req, res) => {
  try {
    const session = await validateDbSession(pool, verifySessionToken(req.headers.cookie));
    if (!session) return sendError(res, "UNAUTHORIZED", "Active DB session required.");
    const gov = evaluateGovernanceAction({
      actorRole: session.role,
      action: "approve_catalogue",
    });
    if (!gov.allowed) return sendError(res, "FORBIDDEN", gov.reason);

    const result = await approveServiceCatalogueItem(pool, {
      itemId: req.params.id,
      approverUserId: session.userId,
      approverRole: session.role,
      requestId: req.requestId,
    });
    if (!result.ok) return sendError(res, result.code, result.error);
    return sendSuccess(res, result.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

// D1-06: Platform & HR — Requisition -> Vacancy -> Applicant -> Interview -> Offer -> Hire
app.post("/api/v1/platform/hr/requisitions", requireAuth(), async (req, res) => {
  try {
    const r = await createRequisition(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/requisitions/:id/approve", requireAuth(), async (req, res) => {
  try {
    const r = await approveRequisition(pool, {
      requisitionId: req.params.id,
      approverUserId: req.auth?.userId,
      approverRole: req.auth?.role,
      decision: req.body?.decision || "Approved",
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/vacancies", requireAuth(), async (req, res) => {
  try {
    const r = await createVacancy(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/applicants", requireAuth(), async (req, res) => {
  try {
    const r = await addApplicant(pool, req.body || {});
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/interviews", requireAuth(), async (req, res) => {
  try {
    const r = await recordInterview(pool, {
      ...req.body,
      interviewerUserId: req.body?.interviewerUserId || req.auth?.userId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/offers", requireAuth(), async (req, res) => {
  try {
    const r = await createOffer(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/offers/:id/approve", requireAuth(), async (req, res) => {
  try {
    const r = await approveOfferAndHire(pool, {
      offerId: req.params.id,
      approverUserId: req.auth?.userId,
      approverRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/requisitions", requireAuth(), async (req, res) => {
  try {
    const status = req.query.status ? String(req.query.status) : null;
    const rows = await pool.query(
      `SELECT id, branch_id AS "branchId", department_id AS "departmentId", role_code AS "roleCode",
              staff_category AS "staffCategory", title, headcount, justification, status,
              requested_by AS "requestedBy", approved_by AS "approvedBy", created_at AS "createdAt"
       FROM hr_requisitions
       WHERE ($1::text IS NULL OR status = $1)
       ORDER BY created_at DESC
       LIMIT 100`,
      [status],
    );
    return sendSuccess(res, { requisitions: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/vacancies", requireAuth(), async (_req, res) => {
  try {
    const rows = await pool.query(
      `SELECT id, requisition_id AS "requisitionId", branch_id AS "branchId", department_id AS "departmentId",
              title, status, published_at AS "publishedAt"
       FROM hr_vacancies
       ORDER BY created_at DESC
       LIMIT 100`,
    );
    return sendSuccess(res, { vacancies: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/applicants", requireAuth(), async (req, res) => {
  try {
    const vacancyId = req.query.vacancyId ? String(req.query.vacancyId) : null;
    const rows = await pool.query(
      `SELECT id, vacancy_id AS "vacancyId", full_name AS "fullName", email, phone, stage, created_at AS "createdAt"
       FROM hr_applicants
       WHERE ($1::text IS NULL OR vacancy_id = $1)
       ORDER BY created_at DESC
       LIMIT 100`,
      [vacancyId],
    );
    return sendSuccess(res, { applicants: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/offers", requireAuth(), async (req, res) => {
  try {
    const status = req.query.status ? String(req.query.status) : null;
    const rows = await pool.query(
      `SELECT o.id, o.applicant_id AS "applicantId", a.full_name AS "applicantName", a.email AS "applicantEmail",
              o.role_code AS "roleCode", o.staff_category AS "staffCategory", o.salary_cents AS "salaryCents",
              o.joining_date AS "joiningDate", o.status, o.proposed_by AS "proposedBy", o.approved_by AS "approvedBy"
       FROM hr_offers o
       JOIN hr_applicants a ON a.id = o.applicant_id
       WHERE ($1::text IS NULL OR o.status = $1)
       ORDER BY o.created_at DESC
       LIMIT 100`,
      [status],
    );
    return sendSuccess(res, { offers: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/employees", requireAuth(), async (req, res) => {
  try {
    const branchId = req.query.branchId ? String(req.query.branchId) : null;
    const category = req.query.staffCategory ? String(req.query.staffCategory) : null;
    const rows = await pool.query(
      `SELECT id, employee_code AS "employeeCode", offer_id AS "offerId", full_name AS "fullName",
              email, phone, role_code AS "roleCode", staff_category AS "staffCategory",
              branch_id AS "branchId", department_id AS "departmentId", joining_date AS "joiningDate", status
       FROM hr_employees
       WHERE ($1::text IS NULL OR branch_id = $1)
         AND ($2::text IS NULL OR staff_category = $2)
       ORDER BY created_at DESC`,
      [branchId, category],
    );
    return sendSuccess(res, { employees: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/employees/:id/checklist", requireAuth(), async (req, res) => {
  try {
    const rows = await pool.query(
      `SELECT id, item_key AS "itemKey", item_label AS "itemLabel", is_completed AS "isCompleted",
              completed_by AS "completedBy", completed_at AS "completedAt",
              evidence_note AS "evidenceNote", evidence_ref AS "evidenceRef",
              verified_by AS "verifiedBy", verified_at AS "verifiedAt"
       FROM hr_onboarding_checklists
       WHERE employee_id = $1
       ORDER BY created_at ASC`,
      [req.params.id],
    );
    return sendSuccess(res, { employeeId: req.params.id, items: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.patch("/api/v1/platform/hr/employees/:id/checklist/:itemId", requireAuth(), async (req, res) => {
  try {
    const r = await toggleOnboardingChecklistItem(pool, {
      employeeId: req.params.id,
      itemId: req.params.itemId,
      isCompleted: Boolean(req.body?.isCompleted),
      evidenceNote: req.body?.evidenceNote,
      evidenceRef: req.body?.evidenceRef,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/employees/:id/separate", requireAuth(), async (req, res) => {
  try {
    const r = await separateEmployee(pool, {
      employeeId: req.params.id,
      reason: req.body?.reason,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/notifications", requireAuth(), async (req, res) => {
  try {
    const recipient = req.query.email ? String(req.query.email).toLowerCase() : null;
    const rows = await pool.query(
      `SELECT id, recipient_email AS "recipientEmail", recipient_name AS "recipientName",
              stage, entity_id AS "entityId", subject, body_text AS "bodyText",
              delivery_status AS "deliveryStatus", provider, created_at AS "createdAt"
       FROM hr_email_notifications
       WHERE ($1::text IS NULL OR recipient_email = $1)
       ORDER BY created_at DESC
       LIMIT 100`,
      [recipient],
    );
    return sendSuccess(res, { notifications: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

// D1-07: Employee Credentials, Expiry Review Tasks, Clinical Privileges & Appointment Letters
app.post("/api/v1/platform/hr/credentials", requireAuth(), async (req, res) => {
  try {
    const r = await addEmployeeCredential(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/credentials", requireAuth(), async (req, res) => {
  try {
    const empId = req.query.employeeId ? String(req.query.employeeId) : null;
    const rows = await pool.query(
      `SELECT id, employee_id AS "employeeId", credential_type AS "credentialType",
              license_number AS "licenseNumber", issuing_authority AS "issuingAuthority",
              issued_date AS "issuedDate", expiry_date AS "expiryDate", document_ref AS "documentRef",
              verification_status AS "verificationStatus", submitted_by AS "submittedBy",
              verified_by AS "verifiedBy", verified_at AS "verifiedAt"
       FROM hr_employee_credentials
       WHERE ($1::text IS NULL OR employee_id = $1)
       ORDER BY created_at DESC`,
      [empId],
    );
    return sendSuccess(res, { credentials: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/credentials/:id/verify", requireAuth(), async (req, res) => {
  try {
    const r = await verifyEmployeeCredential(pool, {
      credentialId: req.params.id,
      decision: req.body?.decision || "Verified",
      rejectionReason: req.body?.rejectionReason,
      approverUserId: req.auth?.userId,
      approverRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/privileges", requireAuth(), async (req, res) => {
  try {
    const r = await grantClinicalPrivilege(pool, {
      ...req.body,
      approverUserId: req.auth?.userId,
      approverRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/privileges/check", requireAuth(), async (req, res) => {
  try {
    const { employeeId, privilegeCode } = req.body || {};
    if (!employeeId || !privilegeCode) {
      return sendError(res, "VALIDATION_ERROR", "employeeId and privilegeCode are required.");
    }
    const decision = await evaluateClinicalActionAuthorization(pool, { employeeId, privilegeCode });
    if (!decision.allowed) return sendError(res, "FORBIDDEN", decision.reason);
    return sendSuccess(res, decision);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/credentials/scan-expiry", requireAuth(), async (req, res) => {
  try {
    const r = await scanAndCreateExpiryReviewTasks(pool, {
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/review-tasks", requireAuth(), async (_req, res) => {
  try {
    const rows = await pool.query(
      `SELECT id, employee_id AS "employeeId", credential_id AS "credentialId",
              task_type AS "taskType", due_date AS "dueDate", status, assigned_role AS "assignedRole",
              created_at AS "createdAt"
       FROM hr_credential_review_tasks
       ORDER BY created_at DESC LIMIT 100`,
    );
    return sendSuccess(res, { tasks: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/letters", requireAuth(), async (req, res) => {
  try {
    const r = await issueAppointmentLetter(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

// D1-08: Shift Rosters, On-Call, Attendance/Overtime & Shift Swaps
app.get("/api/v1/platform/hr/rosters", requireAuth(), async (req, res) => {
  try {
    const empId = req.query.employeeId ? String(req.query.employeeId) : null;
    const rows = await pool.query(
      `SELECT id, employee_id AS "employeeId", branch_id AS "branchId", department_id AS "departmentId",
              location_name AS "locationName", role_code AS "roleCode", shift_type AS "shiftType",
              starts_at AS "startsAt", ends_at AS "endsAt", collision_warning AS "collisionWarning",
              rest_warning AS "restWarning", warning_details AS "warningDetails",
              manager_override_by AS "managerOverrideBy", published_event_key AS "publishedEventKey", status
       FROM hr_shift_rosters
       WHERE ($1::text IS NULL OR employee_id = $1)
       ORDER BY starts_at DESC LIMIT 100`,
      [empId],
    );
    return sendSuccess(res, { rosters: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/rosters", requireAuth(), async (req, res) => {
  try {
    const r = await createShiftRoster(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/rosters/:id/publish", requireAuth(), async (req, res) => {
  try {
    const r = await publishRosterAvailability(pool, {
      rosterId: req.params.id,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/attendance", requireAuth(), async (req, res) => {
  try {
    const empId = req.query.employeeId ? String(req.query.employeeId) : null;
    const rows = await pool.query(
      `SELECT id, employee_id AS "employeeId", roster_id AS "rosterId", work_date AS "workDate",
              clock_in AS "clockIn", clock_out AS "clockOut", total_minutes AS "totalMinutes",
              overtime_minutes AS "overtimeMinutes", status
       FROM hr_attendance_logs
       WHERE ($1::text IS NULL OR employee_id = $1)
       ORDER BY created_at DESC LIMIT 100`,
      [empId],
    );
    return sendSuccess(res, { attendance: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/attendance", requireAuth(), async (req, res) => {
  try {
    const r = await recordAttendance(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/swaps", requireAuth(), async (_req, res) => {
  try {
    const rows = await pool.query(
      `SELECT id, roster_id AS "rosterId", requester_employee_id AS "requesterEmployeeId",
              target_employee_id AS "targetEmployeeId", reason, status, approved_by AS "approvedBy"
       FROM hr_shift_swaps ORDER BY created_at DESC LIMIT 100`,
    );
    return sendSuccess(res, { swaps: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/swaps", requireAuth(), async (req, res) => {
  try {
    const r = await requestShiftSwap(pool, { ...req.body, actorUserId: req.auth?.userId });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/swaps/:id/approve", requireAuth(), async (req, res) => {
  try {
    const r = await approveShiftSwap(pool, {
      swapId: req.params.id,
      approverUserId: req.auth?.userId,
      approverRole: req.auth?.role,
      decision: req.body?.decision || "Approved",
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

// D1-09: Leave Balances/Approvals, Attendance Corrections, Salary Structures & Versioned Payroll Inputs
app.get("/api/v1/platform/hr/leaves/balances", requireAuth(), async (req, res) => {
  try {
    const employeeId = req.query.employeeId ? String(req.query.employeeId) : "";
    if (!employeeId) return sendError(res, "VALIDATION_ERROR", "employeeId is required.");
    const year = req.query.year ? Number(req.query.year) : new Date().getUTCFullYear();
    const r = await getOrInitLeaveBalances(pool, { employeeId, year });
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/leaves", requireAuth(), async (req, res) => {
  try {
    const empId = req.query.employeeId ? String(req.query.employeeId) : null;
    const rows = await pool.query(
      `SELECT id, employee_id AS "employeeId", leave_type AS "leaveType", start_date AS "startDate",
              end_date AS "endDate", days::float AS days, reason, status,
              requested_by AS "requestedBy", approved_by AS "approvedBy"
       FROM hr_leave_requests
       WHERE ($1::text IS NULL OR employee_id = $1)
       ORDER BY created_at DESC LIMIT 100`,
      [empId],
    );
    return sendSuccess(res, { leaves: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/leaves", requireAuth(), async (req, res) => {
  try {
    const r = await submitLeaveRequest(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/leaves/:id/approve", requireAuth(), async (req, res) => {
  try {
    const r = await approveLeaveRequest(pool, {
      leaveRequestId: req.params.id,
      decision: req.body?.decision || "Approved",
      approverUserId: req.auth?.userId,
      approverRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/attendance/corrections", requireAuth(), async (_req, res) => {
  try {
    const rows = await pool.query(
      `SELECT id, attendance_id AS "attendanceId", employee_id AS "employeeId",
              corrected_clock_in AS "correctedClockIn", corrected_clock_out AS "correctedClockOut",
              reason, status, requested_by AS "requestedBy", approved_by AS "approvedBy"
       FROM hr_attendance_corrections ORDER BY created_at DESC LIMIT 100`,
    );
    return sendSuccess(res, { corrections: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/attendance/corrections", requireAuth(), async (req, res) => {
  try {
    const r = await submitAttendanceCorrection(pool, { ...req.body, actorUserId: req.auth?.userId });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/attendance/corrections/:id/approve", requireAuth(), async (req, res) => {
  try {
    const r = await approveAttendanceCorrection(pool, {
      correctionId: req.params.id,
      decision: req.body?.decision || "Approved",
      approverUserId: req.auth?.userId,
      approverRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/salary-structures", requireAuth(), async (req, res) => {
  try {
    const r = await upsertSalaryStructure(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.get("/api/v1/platform/hr/payroll-inputs", requireAuth(), async (req, res) => {
  try {
    const empId = req.query.employeeId ? String(req.query.employeeId) : null;
    const rows = await pool.query(
      `SELECT id, employee_id AS "employeeId", pay_period AS "payPeriod", version,
              base_salary_cents AS "baseSalaryCents", overtime_minutes AS "overtimeMinutes",
              overtime_pay_cents AS "overtimePayCents", unpaid_leave_days::float AS "unpaidLeaveDays",
              unpaid_leave_deduction_cents AS "unpaidLeaveDeductionCents",
              allowances_cents AS "allowancesCents", deductions_cents AS "deductionsCents",
              net_pay_cents AS "netPayCents", is_active AS "isActive", status
       FROM hr_payroll_inputs
       WHERE ($1::text IS NULL OR employee_id = $1)
       ORDER BY created_at DESC LIMIT 100`,
      [empId],
    );
    return sendSuccess(res, { payrollInputs: rows.rows });
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.post("/api/v1/platform/hr/payroll-inputs", requireAuth(), async (req, res) => {
  try {
    const r = await generateVersionedPayrollInput(pool, {
      ...req.body,
      actorUserId: req.auth?.userId,
      actorRole: req.auth?.role,
      requestId: req.requestId,
    });
    if (!r.ok) return sendError(res, r.code, r.error);
    return sendSuccess(res, r.data, 201);
  } catch (err) {
    return sendError(res, "INTERNAL_ERROR", err.message);
  }
});

app.use("/api/d5", createD5Router(pool, broadcast, verifySessionToken));
app.use("/api/d5/v1", createD501Router(pool, verifySessionToken));
app.use("/api/d5/v3", createD503Router(pool, verifySessionToken));
app.use("/api/d5/v4", createD504Router(pool, verifySessionToken));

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
