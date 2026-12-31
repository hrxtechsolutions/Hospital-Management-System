import test from "node:test";
import assert from "node:assert/strict";
import { apiRequest } from "./client.mjs";
import { API_BASE_URL, DB_CONFIGURED } from "./config.mjs";

test("GET /api/events establishes SSE stream with 200 and connected event", async () => {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 1500);
  try {
    const res = await fetch(`${API_BASE_URL}/api/events`, { signal: ac.signal });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") || "", /text\/event-stream/);
    const reader = res.body.getReader();
    const { value } = await reader.read();
    const chunk = new TextDecoder().decode(value);
    assert.match(chunk, /event: connected/);
    assert.match(chunk, /\{"ok":true\}/);
  } finally {
    clearTimeout(timer);
    ac.abort();
  }
});

test("GET /api/unknown-route returns 404", async () => {
  const res = await apiRequest("/api/nonexistent-endpoint-qa");
  assert.equal(res.status, 404);
});

test("GET /api/health returns 200 and table counts when DB is configured", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const res = await apiRequest("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  assert.equal(res.json?.database, "neon-postgres");
  assert.ok(res.json?.counts);
});

test("GET /api/health returns 500 JSON error when DB is not configured", async (t) => {
  if (DB_CONFIGURED) {
    t.skip("Skipped: DB is configured");
    return;
  }
  const res = await apiRequest("/api/health");
  assert.equal(res.status, 500);
  assert.equal(res.json?.ok, false);
});

test("GET /api/bootstrap returns full dataset when DB is configured", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const res = await apiRequest("/api/bootstrap");
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  for (const key of ["departments", "approvals", "files", "users", "patients", "doctors", "appointments", "billing", "activity"]) {
    assert.ok(Array.isArray(res.json[key]), `Expected array for ${key}`);
  }
});
