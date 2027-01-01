import pg from "pg";
import { verifySessionToken } from "../../../server/core/auth.mjs";
import { validateDbSession } from "../../../server/core/session-service.mjs";
import { createStaffCandidate } from "../../../server/core/onboarding-service.mjs";
import { evaluateAccess } from "../../../shared/rbac/access-policy.ts";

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
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Method not allowed." } });
  try {
    const db = getPool();
    const session = await validateDbSession(db, verifySessionToken(req.headers.cookie, SESSION_SECRET));
    if (!session) return res.status(401).json({ ok: false, error: { code: "UNAUTHORIZED", message: "Authentication required." } });

    const decision = evaluateAccess(
      { userId: session.userId, roles: [session.role], hospitalId: "HOSP-1", branchIds: ["BRN-001"] },
      "users",
      "create",
      {},
    );
    if (!decision.allowed) {
      return res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: decision.reason || "Permission denied." } });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const result = await createStaffCandidate(db, {
      ...body,
      actorUserId: session.userId,
      actorRole: session.role,
    });
    if (!result.ok) {
      const status = result.code === "CONFLICT" ? 409 : 400;
      return res.status(status).json({ ok: false, error: { code: result.code, message: result.error } });
    }
    return res.status(201).json({ ok: true, data: result.data });
  } catch (err) {
    return res.status(500).json({ ok: false, error: { code: "INTERNAL_ERROR", message: err.message } });
  }
}
