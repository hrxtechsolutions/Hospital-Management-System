import pg from "pg";
import { verifySessionToken } from "../../server/core/auth.mjs";
import { validateDbSession, switchSessionActiveRole, recordAuthAudit } from "../../server/core/session-service.mjs";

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
  const targetRole = String(body.role || "").trim();
  if (!targetRole) return res.status(400).json({ ok: false, error: "Target role is required." });

  try {
    const db = getPool();
    const session = await validateDbSession(db, verifySessionToken(req.headers.cookie, SESSION_SECRET));
    if (!session) return res.status(401).json({ ok: false, error: "Authentication required." });

    const switched = await switchSessionActiveRole(db, {
      sessionId: session.sessionId,
      userId: session.userId,
      targetRole,
      secret: SESSION_SECRET,
    });
    if (!switched.ok) return res.status(switched.status || 400).json({ ok: false, error: switched.error });

    const secureFlag = process.env.VERCEL || process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader("Set-Cookie", [
      `hms_session=${switched.token}; HttpOnly; Path=/; SameSite=Lax${secureFlag}`,
      `hms_csrf=${switched.csrfToken}; Path=/; SameSite=Lax${secureFlag}`,
    ]);
    await recordAuthAudit(db, {
      actorUserId: session.userId,
      actorRole: targetRole,
      entityId: session.userId,
      action: "active_role_switched",
      metadata: { from: session.role, to: targetRole, sessionId: session.sessionId },
    });
    return res.status(200).json({ ok: true, role: targetRole, availableRoles: session.availableRoles });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
