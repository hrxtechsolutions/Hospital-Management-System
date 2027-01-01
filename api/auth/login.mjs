import pg from "pg";
import { hashPasswordScrypt, verifyPassword, signSessionToken } from "../../server/core/auth.mjs";
import {
  getAvailableRoles,
  recordAuthAudit,
  recordFailedLogin,
  clearFailedLogins,
  createDbSession,
} from "../../server/core/session-service.mjs";

const { Pool } = pg;
let pool;
function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 2,
    });
  }
  return pool;
}

const SESSION_SECRET = process.env.HMS_SESSION_SECRET || "niramio-dev-session-secret-change-in-prod";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed." });

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const { email, password } = body;
  if (!email || !password) return res.status(400).json({ ok: false, error: "Email and password are required." });

  const cleanEmail = String(email).trim().toLowerCase();
  const plainPassword = String(password);

  try {
    const db = getPool();
    const userRes = await db.query(
      `SELECT id, name, email, role, password_hash, status,
              failed_login_attempts, locked_until, token_version, mfa_enabled
       FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [cleanEmail],
    );
    if (userRes.rowCount === 0) {
      return res.status(401).json({ ok: false, error: "Invalid email or password." });
    }
    const u = userRes.rows[0];
    if (u.status === "Locked" || u.status === "Inactive") {
      return res.status(403).json({ ok: false, error: "This account is locked. Contact your administrator." });
    }
    if (u.locked_until && new Date(u.locked_until).getTime() > Date.now()) {
      return res.status(403).json({ ok: false, error: "Account temporarily locked due to failed logins." });
    }

    const check = verifyPassword(plainPassword, u.password_hash);
    if (!check.valid) {
      const lockState = await recordFailedLogin(db, u.id, u.failed_login_attempts);
      await recordAuthAudit(db, {
        actorUserId: u.id,
        actorRole: u.role,
        entityId: u.id,
        action: lockState.locked ? "account_locked" : "login_failed",
        metadata: { attempts: lockState.attempts },
      });
      if (lockState.locked) {
        return res.status(403).json({ ok: false, error: `Account locked for ${lockState.lockoutMinutes} minutes.` });
      }
      return res.status(401).json({ ok: false, error: "Invalid email or password." });
    }

    if (check.needsRehash) {
      const upgradedHash = hashPasswordScrypt(plainPassword);
      await db.query(
        `UPDATE users SET password_hash = $1, updated_at = NOW(), updated_by = 'auth-upgrade' WHERE id = $2`,
        [upgradedHash, u.id],
      );
    }

    await clearFailedLogins(db, u.id);

    if (u.mfa_enabled) {
      const mfaChallenge = signSessionToken(
        { kind: "mfa_challenge", userId: u.id, email: u.email, role: u.role, exp: Date.now() + 5 * 60_000 },
        SESSION_SECRET,
      );
      return res.status(200).json({ ok: true, mfaRequired: true, mfaChallenge, role: u.role, email: u.email });
    }

    const availableRoles = await getAvailableRoles(db, u.id, u.role);
    const { token, csrfToken, sessionId } = await createDbSession(db, {
      user: u,
      activeRole: u.role,
      availableRoles,
      secret: SESSION_SECRET,
      req,
    });

    const secureFlag = process.env.VERCEL || process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader("Set-Cookie", [
      `hms_session=${token}; HttpOnly; Path=/; SameSite=Lax${secureFlag}`,
      `hms_csrf=${csrfToken}; Path=/; SameSite=Lax${secureFlag}`,
    ]);

    await db.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [u.role, `Signed in · ${u.email}`]).catch(() => {});
    await recordAuthAudit(db, {
      actorUserId: u.id,
      actorRole: u.role,
      entityId: u.id,
      action: "login_success",
      metadata: { sessionId, activeRole: u.role },
    });

    return res.status(200).json({
      ok: true,
      role: u.role,
      availableRoles,
      user: { id: u.id, name: u.name, email: u.email, role: u.role, mfaEnabled: Boolean(u.mfa_enabled) },
      csrfToken,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
