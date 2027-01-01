import { sendError } from "./http.mjs";

/**
 * Lightweight in-memory sliding-window rate limiter for auth endpoints.
 * Returns standard API v1 `429 RATE_LIMITED` envelope with `Retry-After`.
 */
export function createRateLimiter({
  windowMs = 60_000,
  max = 15,
  keyFn = (req) => {
    const ip = req.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() || req.ip || "unknown";
    const email = String(req.body?.email || "").trim().toLowerCase();
    return `${ip}:${email}`;
  },
} = {}) {
  const hits = new Map();

  function check(key, now = Date.now()) {
    const cutoff = now - windowMs;
    const list = (hits.get(key) || []).filter((ts) => ts > cutoff);
    if (list.length >= max) {
      const oldest = list[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      hits.set(key, list);
      return { allowed: false, retryAfterSec, remaining: 0 };
    }
    list.push(now);
    hits.set(key, list);
    return { allowed: true, retryAfterSec: 0, remaining: max - list.length };
  }

  function middleware(req, res, next) {
    const key = keyFn(req);
    const result = check(key);
    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSec));
      return sendError(
        res,
        "RATE_LIMITED",
        `Too many requests. Please try again in ${result.retryAfterSec}s.`,
        { retryAfterSeconds: result.retryAfterSec },
      );
    }
    next();
  }

  function reset() {
    hits.clear();
  }

  return { check, middleware, reset };
}
