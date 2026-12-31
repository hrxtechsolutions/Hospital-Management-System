import test from "node:test";
import assert from "node:assert/strict";
import { apiRequest } from "./client.mjs";
import { DB_CONFIGURED } from "./config.mjs";
import { syntheticQrBooking, syntheticActivity } from "./fixtures.mjs";

test("POST /api/qr-bookings creates atomic patient, user, appointment, and bill", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const res = await apiRequest("/api/qr-bookings", {
    method: "POST",
    body: syntheticQrBooking,
  });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  assert.ok(res.json?.patientId);
  assert.ok(res.json?.userId);
  assert.ok(res.json?.billId);
});

test("POST /api/activity logs an activity event", async (t) => {
  if (!DB_CONFIGURED) {
    t.skip("BLOCKED: DATABASE_URL is not configured");
    return;
  }
  const res = await apiRequest("/api/activity", {
    method: "POST",
    body: syntheticActivity,
  });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
});
