import test from "node:test";
import assert from "node:assert/strict";
import { apiRequest } from "./client.mjs";
import { DB_CONFIGURED } from "./config.mjs";
import { syntheticApproval } from "./fixtures.mjs";

test("PATCH /api/departments/:id/status updates status when DB is configured", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const res = await apiRequest("/api/departments/1/status", {
    method: "PATCH",
    body: { status: "Active", role: "QA Automation" },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
});

test("PATCH /api/departments/999999/status returns 404 for nonexistent department", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const res = await apiRequest("/api/departments/999999/status", {
    method: "PATCH",
    body: { status: "Paused" },
  });
  assert.equal(res.status, 404);
});

test("POST /api/approvals creates approval and PATCH /api/approvals/:id updates it", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const createRes = await apiRequest("/api/approvals", {
    method: "POST",
    body: syntheticApproval,
  });
  assert.equal(createRes.status, 200);
  assert.equal(createRes.json?.ok, true);

  const patchRes = await apiRequest(`/api/approvals/${syntheticApproval.id}`, {
    method: "PATCH",
    body: { status: "Approved", updatedAt: "2026-12-29", role: "QA Automation", title: syntheticApproval.title },
  });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.json?.ok, true);
});
