import pg from "pg";
import { verifySessionToken } from "../../server/core/auth.mjs";
import { validateDbSession } from "../../server/core/session-service.mjs";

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
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "Method not allowed." });
  const decoded = verifySessionToken(req.headers.cookie, SESSION_SECRET);
  try {
    const session = await validateDbSession(getPool(), decoded);
    if (!session) return res.status(401).json({ ok: false, error: "Not authenticated or session revoked." });
    return res.status(200).json({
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
    return res.status(500).json({ ok: false, error: err.message });
  }
}
