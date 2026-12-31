import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  hashPasswordScrypt,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
} from "../server/core/auth.mjs";

test("scrypt password hashing creates unique salted hashes and verifies accurately", () => {
  const h1 = hashPasswordScrypt("StrongPass!123");
  const h2 = hashPasswordScrypt("StrongPass!123");
  assert.ok(h1.startsWith("scrypt$"));
  assert.notEqual(h1, h2, "Each hash should use a unique random salt");

  assert.deepEqual(verifyPassword("StrongPass!123", h1), { valid: true, needsRehash: false });
  assert.deepEqual(verifyPassword("WrongPass!", h1), { valid: false, needsRehash: false });
});

test("legacy SHA-256 hashes verify and request transparent rehash to scrypt", () => {
  const legacy = crypto.createHash("sha256").update("carepoint:CarePointDemo!").digest("hex");
  assert.deepEqual(verifyPassword("CarePointDemo!", legacy), { valid: true, needsRehash: true });
  assert.deepEqual(verifyPassword("Wrong!", legacy), { valid: false, needsRehash: false });
});

test("session tokens enforce signature integrity, length check, and expiration", () => {
  const secret = "test-secret-key";
  const validToken = signSessionToken(
    { userId: "USR-T01", role: "Admin", exp: Date.now() + 60_000 },
    secret,
  );
  const parsed = verifySessionToken(`hms_session=${validToken}`, secret);
  assert.equal(parsed?.userId, "USR-T01");
  assert.equal(parsed?.role, "Admin");

  // Tampered signature of different length should return null without throwing
  assert.equal(verifySessionToken(`hms_session=${validToken}xyz`, secret), null);

  // Wrong secret
  assert.equal(verifySessionToken(`hms_session=${validToken}`, "other-secret"), null);

  // Expired token
  const expired = signSessionToken({ userId: "USR-T01", role: "Admin", exp: Date.now() - 1000 }, secret);
  assert.equal(verifySessionToken(`hms_session=${expired}`, secret), null);
});
