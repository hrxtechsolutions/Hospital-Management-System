import crypto from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const PRIVILEGED_MFA_ROLES = new Set([
  "SuperAdmin",
  "Admin",
  "HospitalManagement",
  "Doctor",
  "Surgeon",
  "Anesthesiologist",
  "Pathologist",
  "Pharmacy",
  "Finance",
  "HR",
  "Security",
]);

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str) {
  const clean = String(str || "")
    .toUpperCase()
    .replace(/=+$/, "")
    .replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Generates a 20-byte random base32 TOTP secret.
 */
export function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

/**
 * Computes a 6-digit RFC 6238 TOTP code for the given unix time (ms).
 */
export function computeTotpCode(secretBase32, timestampMs = Date.now(), stepSeconds = 30, digits = 6) {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const mod = Math.pow(10, digits);
  return String(codeInt % mod).padStart(digits, "0");
}

/**
 * Verifies a 6-digit TOTP code allowing ±1 time step skew (±30s).
 */
export function verifyTotpCode(secretBase32, inputCode, timestampMs = Date.now(), windowSteps = 1) {
  const normalized = String(inputCode || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;

  const inputBuf = Buffer.from(normalized);
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const candidate = computeTotpCode(secretBase32, timestampMs + delta * 30_000);
    const candBuf = Buffer.from(candidate);
    if (inputBuf.length === candBuf.length && crypto.timingSafeEqual(inputBuf, candBuf)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri({ secretBase32, email, issuer = "niramio HMS" }) {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

export function generateBackupCodes(count = 6) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export function hashBackupCode(code) {
  return crypto
    .createHash("sha256")
    .update(`niramio-backup:${String(code || "").trim().toUpperCase()}`)
    .digest("hex");
}
