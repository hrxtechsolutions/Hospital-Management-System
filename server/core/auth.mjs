import crypto from "node:crypto";

const SCRYPT_PREFIX = "scrypt";
const KEY_LEN = 64;

/**
 * Hashes a plaintext password using Node's built-in salted scrypt.
 * Stored format: `scrypt$<saltHex>$<hashHex>`
 */
export function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, KEY_LEN).toString("hex");
  return `${SCRYPT_PREFIX}$${salt}$${derived}`;
}

/**
 * Legacy SHA-256 verifier kept only so existing seeded demo accounts
 * seamlessly upgrade to salted scrypt on their next login.
 */
function legacySha256Hash(password) {
  return crypto.createHash("sha256").update(`carepoint:${String(password)}`).digest("hex");
}

/**
 * Verifies a plaintext password against either a salted scrypt hash
 * or a legacy SHA-256 hash. Returns `{ valid, needsRehash }`.
 */
export function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string" || !storedHash) {
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith(`${SCRYPT_PREFIX}$`)) {
    const parts = storedHash.split("$");
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(password, salt, KEY_LEN);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return { valid: false, needsRehash: false };
    return { valid: crypto.timingSafeEqual(derived, expected), needsRehash: false };
  }

  const legacyActual = Buffer.from(legacySha256Hash(password), "hex");
  const legacyExpected = Buffer.from(storedHash, "hex");
  if (legacyActual.length !== legacyExpected.length) {
    return { valid: false, needsRehash: false };
  }
  const valid = crypto.timingSafeEqual(legacyActual, legacyExpected);
  return { valid, needsRehash: valid };
}

export function hashToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken || "")).digest("hex");
}

export function signSessionToken(payload, secret) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifySessionToken(cookieHeader, secret) {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|;\s*)hms_session=([^;]+)/);
  if (!match) return null;
  const [data, sig] = match[1].split(".");
  if (!data || !sig) return null;
  const expected = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (typeof payload.exp === "number" && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}
