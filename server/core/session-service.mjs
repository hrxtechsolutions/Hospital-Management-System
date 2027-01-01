import crypto from "node:crypto";
import { hashToken, signSessionToken } from "./auth.mjs";

export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_MINUTES = 15;
export const SESSION_TTL_HOURS = 8;
export const RESET_TOKEN_TTL_MINUTES = 15;

export function getClientMeta(req) {
  const ip = req?.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() || req?.ip || null;
  const userAgent = String(req?.headers?.["user-agent"] || "").slice(0, 240) || null;
  return { ip, userAgent };
}

/**
 * Resolves all unique roles assigned to a user (`users.role` + active `staff_assignments`).
 */
export async function getAvailableRoles(db, userId, primaryRole) {
  const set = new Set([primaryRole]);
  try {
    const res = await db.query(
      `SELECT DISTINCT role_code FROM staff_assignments
       WHERE user_id = $1 AND status = 'Active' AND (ends_at IS NULL OR ends_at > NOW())`,
      [userId],
    );
    for (const r of res.rows) {
      if (r.role_code) set.add(r.role_code);
    }
  } catch {
    // Fallback gracefully to primary role if staff_assignments is unavailable.
  }
  return [...set];
}

export async function recordAuthAudit(
  db,
  { requestId = null, actorUserId = null, actorRole = "System", entityId, action, metadata = {} },
) {
  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,'auth',$4,$5,$6::jsonb)`,
      [requestId, actorUserId, actorRole, String(entityId || "unknown"), action, JSON.stringify(metadata)],
    )
    .catch(() => {});
}

export async function recordFailedLogin(db, userId, currentAttempts) {
  const nextAttempts = Number(currentAttempts || 0) + 1;
  const shouldLock = nextAttempts >= LOCKOUT_THRESHOLD;
  if (shouldLock) {
    await db.query(
      `UPDATE users
       SET failed_login_attempts = $1,
           locked_until = NOW() + ($2 || ' minutes')::interval,
           updated_at = NOW(),
           updated_by = 'auth-lockout'
       WHERE id = $3`,
      [nextAttempts, String(LOCKOUT_MINUTES), userId],
    );
  } else {
    await db.query(
      `UPDATE users SET failed_login_attempts = $1, updated_at = NOW() WHERE id = $2`,
      [nextAttempts, userId],
    );
  }
  return { attempts: nextAttempts, locked: shouldLock, lockoutMinutes: shouldLock ? LOCKOUT_MINUTES : 0 };
}

export async function clearFailedLogins(db, userId) {
  await db.query(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1`,
    [userId],
  );
}

export async function createDbSession(db, { user, activeRole, availableRoles, secret, req }) {
  const sessionId = `ses_${crypto.randomUUID()}`;
  const csrfToken = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000);
  const tokenVersion = Number(user.token_version || 1);
  const { ip, userAgent } = getClientMeta(req);

  await db.query(
    `INSERT INTO auth_sessions (
       session_id, user_id, active_role, available_roles, token_version,
       csrf_token, ip_address, user_agent, expires_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [sessionId, user.id, activeRole, availableRoles, tokenVersion, csrfToken, ip, userAgent, expiresAt.toISOString()],
  );

  const token = signSessionToken(
    {
      sid: sessionId,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: activeRole,
      tv: tokenVersion,
      csrf: csrfToken,
      iat: Date.now(),
      exp: expiresAt.getTime(),
    },
    secret,
  );

  return { sessionId, csrfToken, token, expiresAt };
}

export async function validateDbSession(db, decoded) {
  if (!decoded) return null;
  if (!decoded.sid) {
    // Legacy stateless tokens issued before migration 005 are rejected for strict revocation.
    return null;
  }

  const res = await db.query(
    `SELECT s.session_id, s.user_id, s.active_role, s.available_roles, s.token_version,
            s.expires_at, s.revoked_at, u.name, u.email, u.status, u.token_version AS current_tv
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.session_id = $1
     LIMIT 1`,
    [decoded.sid],
  );
  if (res.rowCount === 0) return null;
  const row = res.rows[0];
  if (row.revoked_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  if (row.status === "Locked" || row.status === "Inactive") return null;
  if (Number(row.token_version) !== Number(row.current_tv)) return null;

  return {
    sessionId: row.session_id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    role: row.active_role,
    availableRoles: row.available_roles || [row.active_role],
    tokenVersion: Number(row.current_tv),
    expiresAt: row.expires_at,
  };
}

export async function revokeDbSession(db, sessionId, reason = "logout") {
  if (!sessionId) return false;
  const res = await db.query(
    `UPDATE auth_sessions
     SET revoked_at = NOW(), revoked_reason = $1
     WHERE session_id = $2 AND revoked_at IS NULL`,
    [reason, sessionId],
  );
  return res.rowCount > 0;
}

export async function revokeAllUserSessions(db, userId, reason = "privilege_change", bumpVersion = true) {
  const res = await db.query(
    `UPDATE auth_sessions
     SET revoked_at = NOW(), revoked_reason = $1
     WHERE user_id = $2 AND revoked_at IS NULL`,
    [reason, userId],
  );
  if (bumpVersion) {
    await db.query(
      `UPDATE users SET token_version = token_version + 1, updated_at = NOW() WHERE id = $1`,
      [userId],
    );
  }
  return res.rowCount;
}

export async function switchSessionActiveRole(db, { sessionId, userId, targetRole, secret }) {
  const res = await db.query(
    `SELECT s.session_id, s.available_roles, s.csrf_token, s.expires_at, s.token_version,
            u.name, u.email
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.session_id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL
     LIMIT 1`,
    [sessionId, userId],
  );
  if (res.rowCount === 0) return { ok: false, error: "Session not found or revoked." };

  const row = res.rows[0];
  const allowed = Array.isArray(row.available_roles) ? row.available_roles : [];
  if (!allowed.includes(targetRole)) {
    return { ok: false, error: `Role "${targetRole}" is not assigned to this account.`, status: 403 };
  }

  await db.query(
    `UPDATE auth_sessions SET active_role = $1, last_seen_at = NOW() WHERE session_id = $2`,
    [targetRole, sessionId],
  );

  const token = signSessionToken(
    {
      sid: row.session_id,
      userId,
      name: row.name,
      email: row.email,
      role: targetRole,
      tv: Number(row.token_version),
      csrf: row.csrf_token,
      iat: Date.now(),
      exp: new Date(row.expires_at).getTime(),
    },
    secret,
  );

  return { ok: true, role: targetRole, token, csrfToken: row.csrf_token };
}

export async function issuePasswordResetToken(db, { userId, ip = null }) {
  const rawToken = `rst_${crypto.randomBytes(24).toString("base64url")}`;
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60_000);

  await db.query(
    `INSERT INTO password_reset_tokens (token_hash, user_id, requested_ip, expires_at)
     VALUES ($1,$2,$3,$4)`,
    [tokenHash, userId, ip, expiresAt.toISOString()],
  );
  return { rawToken, expiresAt };
}

export async function consumePasswordResetToken(db, rawToken, newPasswordHash) {
  const tokenHash = hashToken(rawToken);
  const res = await db.query(
    `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = $1 LIMIT 1`,
    [tokenHash],
  );
  if (res.rowCount === 0) return { ok: false, error: "Invalid reset token." };
  const row = res.rows[0];
  if (row.used_at) return { ok: false, error: "Reset token has already been used." };
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return { ok: false, error: "Reset token has expired." };
  }

  await db.query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`, [row.id]);
  await db.query(
    `UPDATE users
     SET password_hash = $1,
         password_changed_at = NOW(),
         failed_login_attempts = 0,
         locked_until = NULL,
         token_version = token_version + 1,
         updated_at = NOW(),
         updated_by = 'password-reset'
     WHERE id = $2`,
    [newPasswordHash, row.user_id],
  );
  await revokeAllUserSessions(db, row.user_id, "password_reset", false);
  return { ok: true, userId: row.user_id };
}
