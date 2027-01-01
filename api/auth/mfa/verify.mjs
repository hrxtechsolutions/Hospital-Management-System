import pg from "pg";
import { verifySessionToken } from "../../../server/core/auth.mjs";
import { verifyTotpCode, hashBackupCode } from "../../../server/core/mfa.mjs";
import {
  getAvailableRoles,
  createDbSession,
  validateDbSession,
  recordAuthAudit,
} from "../../../server/core/session-service.mjs";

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
  const { code, mfaChallenge } = body;
  if (!code) return res.status(400).json({ ok: false, error: "6-digit verification code is required." });

  try {
    const db = getPool();
    let userId = null;
    let isLoginFlow = false;

    if (mfaChallenge) {
      const challenge = verifySessionToken(`hms_session=${mfaChallenge}`, SESSION_SECRET);
      if (!challenge || challenge.kind !== "mfa_challenge") {
        return res.status(401).json({ ok: false, error: "Invalid or expired MFA challenge." });
      }
      userId = challenge.userId;
      isLoginFlow = true;
    } else {
      const session = await validateDbSession(db, verifySessionToken(req.headers.cookie, SESSION_SECRET));
      if (!session) return res.status(401).json({ ok: false, error: "Authentication required." });
      userId = session.userId;
    }

    const secRes = await db.query(
      `SELECT secret_base32, backup_code_hashes FROM auth_mfa_secrets WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    if (secRes.rowCount === 0) return res.status(404).json({ ok: false, error: "MFA is not enrolled." });

    const { secret_base32: secretBase32, backup_code_hashes: backupHashes } = secRes.rows[0];
    let verified = verifyTotpCode(secretBase32, code);
    let usedBackup = false;

    if (!verified && Array.isArray(backupHashes)) {
      const candidateHash = hashBackupCode(code);
      if (backupHashes.includes(candidateHash)) {
        verified = true;
        usedBackup = true;
        await db.query(
          `UPDATE auth_mfa_secrets SET backup_code_hashes = array_remove(backup_code_hashes, $1), updated_at = NOW() WHERE user_id = $2`,
          [candidateHash, userId],
        );
      }
    }

    if (!verified) return res.status(401).json({ ok: false, error: "Invalid MFA verification code." });

    await db.query(`UPDATE auth_mfa_secrets SET verified_at = NOW(), updated_at = NOW() WHERE user_id = $1`, [userId]);
    await db.query(`UPDATE users SET mfa_enabled = TRUE, updated_at = NOW() WHERE id = $1`, [userId]);

    if (!isLoginFlow) return res.status(200).json({ ok: true, mfaEnabled: true, usedBackup });

    const userRes = await db.query(`SELECT id, name, email, role, token_version FROM users WHERE id = $1 LIMIT 1`, [userId]);
    const u = userRes.rows[0];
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
    await recordAuthAudit(db, {
      actorUserId: u.id,
      actorRole: u.role,
      entityId: u.id,
      action: "mfa_login_success",
      metadata: { sessionId, usedBackup },
    });
    return res.status(200).json({
      ok: true,
      role: u.role,
      availableRoles,
      user: { id: u.id, name: u.name, email: u.email, role: u.role, mfaEnabled: true },
      csrfToken,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
