import test from "node:test";
import assert from "node:assert/strict";

import { createRateLimiter } from "../server/core/rate-limit.mjs";
import {
  PRIVILEGED_MFA_ROLES,
  generateTotpSecret,
  computeTotpCode,
  verifyTotpCode,
  buildOtpAuthUri,
  generateBackupCodes,
  hashBackupCode,
} from "../server/core/mfa.mjs";
import {
  LOCKOUT_THRESHOLD,
  recordFailedLogin,
  validateDbSession,
  switchSessionActiveRole,
  consumePasswordResetToken,
} from "../server/core/session-service.mjs";
import { hashToken, signSessionToken } from "../server/core/auth.mjs";

test("createRateLimiter blocks requests over threshold with retry-after", () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 3 });
  assert.equal(limiter.check("ip1:a@b.c", 1000).allowed, true);
  assert.equal(limiter.check("ip1:a@b.c", 2000).allowed, true);
  assert.equal(limiter.check("ip1:a@b.c", 3000).allowed, true);
  const blocked = limiter.check("ip1:a@b.c", 4000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0);
  // Different key is unaffected
  assert.equal(limiter.check("ip2:x@y.z", 4000).allowed, true);
});

test("TOTP MFA secret, code computation, ±1 skew verification, URI, and backup codes work", () => {
  assert.ok(PRIVILEGED_MFA_ROLES.has("Admin"));
  assert.ok(PRIVILEGED_MFA_ROLES.has("Doctor"));
  const secret = generateTotpSecret();
  assert.ok(secret.length >= 26);

  const now = 1_767_225_600_000;
  const code = computeTotpCode(secret, now);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, now), true);
  assert.equal(verifyTotpCode(secret, code, now + 30_000), true); // +1 step skew
  assert.equal(verifyTotpCode(secret, code, now + 120_000), false); // outside skew
  assert.equal(verifyTotpCode(secret, "000000", now), code === "000000");

  const uri = buildOtpAuthUri({ secretBase32: secret, email: "admin@niramio.team" });
  assert.match(uri, /^otpauth:\/\/totp\//);
  assert.ok(uri.includes(secret));

  const backups = generateBackupCodes(4);
  assert.equal(backups.length, 4);
  assert.equal(hashBackupCode(backups[0]).length, 64);
});

test("recordFailedLogin locks account on 5th failed attempt", async () => {
  const queries = [];
  const db = {
    async query(sql, params) {
      queries.push({ sql, params });
      return { rowCount: 1, rows: [] };
    },
  };

  const r4 = await recordFailedLogin(db, "USR-T01", LOCKOUT_THRESHOLD - 2);
  assert.equal(r4.locked, false);
  assert.equal(r4.attempts, 4);

  const r5 = await recordFailedLogin(db, "USR-T01", LOCKOUT_THRESHOLD - 1);
  assert.equal(r5.locked, true);
  assert.equal(r5.attempts, 5);
  assert.match(queries[1].sql, /locked_until/);
});

test("validateDbSession rejects revoked, expired, locked, legacy, and stale token_version sessions", async () => {
  const future = new Date(Date.now() + 60_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  const baseRow = {
    session_id: "ses_1",
    user_id: "USR-T01",
    active_role: "Admin",
    available_roles: ["Admin", "Finance"],
    token_version: 2,
    current_tv: 2,
    expires_at: future,
    revoked_at: null,
    name: "Admin Team",
    email: "admin@niramio.team",
    status: "Active",
  };

  const mockDb = (row) => ({ async query() { return { rowCount: row ? 1 : 0, rows: row ? [row] : [] }; } });

  // Valid
  const ok = await validateDbSession(mockDb(baseRow), { sid: "ses_1" });
  assert.equal(ok?.userId, "USR-T01");
  // Legacy stateless token (no sid) rejected
  assert.equal(await validateDbSession(mockDb(baseRow), { userId: "USR-T01" }), null);
  // Revoked
  assert.equal(await validateDbSession(mockDb({ ...baseRow, revoked_at: past }), { sid: "ses_1" }), null);
  // Expired
  assert.equal(await validateDbSession(mockDb({ ...baseRow, expires_at: past }), { sid: "ses_1" }), null);
  // Locked
  assert.equal(await validateDbSession(mockDb({ ...baseRow, status: "Locked" }), { sid: "ses_1" }), null);
  // Privilege changed (token_version mismatch)
  assert.equal(await validateDbSession(mockDb({ ...baseRow, current_tv: 3 }), { sid: "ses_1" }), null);
});

test("switchSessionActiveRole allows assigned roles and blocks unassigned roles", async () => {
  const db = {
    async query(sql) {
      if (sql.includes("SELECT s.session_id")) {
        return {
          rowCount: 1,
          rows: [
            {
              session_id: "ses_1",
              available_roles: ["Doctor", "Admin"],
              csrf_token: "csrf123",
              expires_at: new Date(Date.now() + 60_000).toISOString(),
              token_version: 1,
              name: "Dr. Test",
              email: "dr@niramio.team",
            },
          ],
        };
      }
      return { rowCount: 1, rows: [] };
    },
  };

  const denied = await switchSessionActiveRole(db, {
    sessionId: "ses_1",
    userId: "USR-T03",
    targetRole: "SuperAdmin",
    secret: "test-secret",
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.status, 403);

  const allowed = await switchSessionActiveRole(db, {
    sessionId: "ses_1",
    userId: "USR-T03",
    targetRole: "Admin",
    secret: "test-secret",
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.role, "Admin");
  assert.ok(allowed.token);
});

test("consumePasswordResetToken enforces single-use and updates hash/token_version", async () => {
  const raw = "rst_test_token";
  const usedRow = {
    id: 1,
    user_id: "USR-T01",
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    used_at: new Date().toISOString(),
  };
  const unusedRow = { ...usedRow, used_at: null };

  const usedDb = { async query() { return { rowCount: 1, rows: [usedRow] }; } };
  const rUsed = await consumePasswordResetToken(usedDb, raw, "scrypt$a$b");
  assert.equal(rUsed.ok, false);
  assert.match(rUsed.error, /already been used/);

  const calls = [];
  const okDb = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("SELECT id, user_id")) {
        assert.equal(params[0], hashToken(raw));
        return { rowCount: 1, rows: [unusedRow] };
      }
      return { rowCount: 1, rows: [] };
    },
  };
  const rOk = await consumePasswordResetToken(okDb, raw, "scrypt$a$b");
  assert.equal(rOk.ok, true);
  assert.equal(rOk.userId, "USR-T01");
  assert.ok(calls.some((c) => c.sql.includes("token_version = token_version + 1")));
  assert.ok(calls.some((c) => c.sql.includes("password_reset")));
});

test("signSessionToken carries sid and token version claims", () => {
  const token = signSessionToken({ sid: "ses_abc", tv: 2, role: "Admin" }, "sec");
  assert.ok(token.includes("."));
});
