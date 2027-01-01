import pg from "pg";
import { hashPasswordScrypt } from "../../../server/core/auth.mjs";
import { consumePasswordResetToken, recordAuthAudit } from "../../../server/core/session-service.mjs";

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
  const { token, newPassword } = body;
  if (!token || !newPassword || String(newPassword).length < 8) {
    return res.status(400).json({ ok: false, error: "Valid token and new password (min 8 characters) are required." });
  }

  try {
    const db = getPool();
    const result = await consumePasswordResetToken(db, String(token), hashPasswordScrypt(String(newPassword)));
    if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
    await recordAuthAudit(db, {
      actorUserId: result.userId,
      actorRole: "System",
      entityId: result.userId,
      action: "password_reset_completed",
      metadata: { sessionsRevoked: true },
    });
    return res.status(200).json({ ok: true, message: "Password updated and all previous sessions revoked." });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
