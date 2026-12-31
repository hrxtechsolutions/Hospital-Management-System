import crypto from "node:crypto";
import pg from "pg";
import { hashPasswordScrypt, verifyPassword, signSessionToken } from "../../server/core/auth.mjs";

const { Pool } = pg;

let pool;
function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is not configured in Vercel Environment Variables.");
    }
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
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const { email, password } = body;
  if (!email || !password) {
    return res.status(400).json({ ok: false, error: "Email and password are required." });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const plainPassword = String(password);

  try {
    const db = getPool();
    const userRes = await db.query(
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

    if (check.needsRehash) {
      const upgradedHash = hashPasswordScrypt(plainPassword);
      await db.query(
        `UPDATE users SET password_hash = $1, updated_at = NOW(), updated_by = 'auth-upgrade' WHERE id = $2`,
        [upgradedHash, u.id],
      );
    }

    const csrfToken = crypto.randomBytes(24).toString("hex");
    const token = signSessionToken(
      {
        userId: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        csrf: csrfToken,
        iat: Date.now(),
        exp: Date.now() + 8 * 3600 * 1000,
      },
      SESSION_SECRET,
    );

    const secureFlag = process.env.VERCEL || process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader("Set-Cookie", [
      `hms_session=${token}; HttpOnly; Path=/; SameSite=Lax${secureFlag}`,
      `hms_csrf=${csrfToken}; Path=/; SameSite=Lax${secureFlag}`,
    ]);

    await db.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
      u.role,
      `Signed in · ${u.email}`,
    ]).catch(() => {});

    return res.status(200).json({
      ok: true,
      role: u.role,
      user: { id: u.id, name: u.name, email: u.email, role: u.role },
      csrfToken,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
