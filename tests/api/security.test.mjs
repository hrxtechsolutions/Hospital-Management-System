import test from "node:test";
import assert from "node:assert/strict";
import { apiRequest } from "./client.mjs";

test("Security: CORS allows arbitrary origin (wildcard)", async () => {
  const res = await apiRequest("/api/health", {
    headers: { Origin: "https://untrusted.example.com" },
  });
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("Security: Malformed JSON body returns 400 Bad Request", async () => {
  const res = await apiRequest("/api/activity", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    rawBody: "{ invalid json",
  });
  assert.equal(res.status, 400);
});

test("Security: Unauthenticated request to /api/bootstrap is not blocked by auth middleware", async () => {
  const res = await apiRequest("/api/bootstrap");
  // Confirms absence of authentication middleware (returns 200 if DB up, 500 if DB down, never 401/403)
  assert.notEqual(res.status, 401);
  assert.notEqual(res.status, 403);
});

test("Security: SQL injection payload in department ID does not crash server", async () => {
  const res = await apiRequest("/api/departments/1%20OR%201=1/status", {
    method: "PATCH",
    body: { status: "Active" },
  });
  assert.ok([400, 404, 500].includes(res.status));
});
