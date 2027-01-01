import pg from "pg";
import { issuePasswordResetToken, recordAuthAudit, getClientMeta } from "../../../server/core/session-service.mjs";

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

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed." });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const cleanEmail = String(body.email || "").trim().toLowerCase();
  if (!cleanEmail) return res.status(400).json({ ok: false, error: "Email is required." });

  try {
    const db = getPool();
    const userRes = await db.query(`SELECT id, role FROM users WHERE LOWER(email) = $1 LIMIT 1`, [cleanEmail]);
    if (userRes.rowCount > 0) {
      const u = userRes.rows[0];
      const { ip } = getClientMeta(req);
      await issuePasswordResetToken(db, { userId: u.id, ip });
      await recordAuthAudit(db, {
        actorUserId: u.id,
        actorRole: u.role,
        entityId: u.id,
        action: "password_reset_requested",
      });
    }
    return res.status(200).json({
      ok: true,
      message: "If an account exists for that email, a password reset link has been generated.",
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
