import pg from "pg";
import { verifySessionToken } from "../../server/core/auth.mjs";
import { revokeDbSession, recordAuthAudit } from "../../server/core/session-service.mjs";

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
  const decoded = verifySessionToken(req.headers.cookie, SESSION_SECRET);
  if (decoded?.sid) {
    const db = getPool();
    await revokeDbSession(db, decoded.sid, "logout").catch(() => {});
    await recordAuthAudit(db, {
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
  return res.status(200).json({ ok: true });
}
