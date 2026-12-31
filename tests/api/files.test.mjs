import test from "node:test";
import assert from "node:assert/strict";
import { apiRequest } from "./client.mjs";
import { DB_CONFIGURED } from "./config.mjs";
import { syntheticFile } from "./fixtures.mjs";

test("POST /api/files, GET /api/files/:id/download, DELETE /api/files/:id lifecycle", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const uploadRes = await apiRequest("/api/files", {
    method: "POST",
    body: syntheticFile,
  });
  assert.equal(uploadRes.status, 200);
  assert.equal(uploadRes.json?.ok, true);
  assert.equal(uploadRes.json?.file?.id, syntheticFile.id);

  const dlRes = await apiRequest(`/api/files/${syntheticFile.id}/download`);
  assert.equal(dlRes.status, 200);
  assert.match(dlRes.text, /Synthetic QA Lab Report Content/);

  const delRes = await apiRequest(`/api/files/${syntheticFile.id}?role=QA`, {
    method: "DELETE",
  });
  assert.equal(delRes.status, 200);
  assert.equal(delRes.json?.ok, true);
});

test("POST /api/files/cleanup executes expired file cleanup", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const res = await apiRequest("/api/files/cleanup", { method: "POST" });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  assert.ok(Array.isArray(res.json?.deleted));
});
