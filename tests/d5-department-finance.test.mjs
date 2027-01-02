import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createD503Router } from "../server/d5-03-routes.mjs";

function makeMockPool() {
  return {
    async query(sql, params) {
      if (sql.includes("FROM d5_charge_events")) {
        return {
          rows: [
            { id: "CHG-1", patient_id: "PT-1", source_type: params[0].replace(/%/g, ""), service_code: "SVC-1", amount_paise: 50000, status: "Paid" },
            { id: "CHG-2", patient_id: "PT-2", source_type: params[0].replace(/%/g, ""), service_code: "SVC-2", amount_paise: 25000, status: "Posted" },
          ],
        };
      }
      if (sql.includes("FROM d5_tariffs")) {
        return { rows: [{ id: "TRF-1", service_code: "SVC-1", amount_paise: 50000, is_active: true }] };
      }
      return { rows: [] };
    },
  };
}

function makeApp(role) {
  const app = express();
  app.use(express.json());
  const verifySessionToken = (cookie) => (cookie && cookie.includes("valid=1") ? { role, csrf: "csrf-ok", email: `${role.toLowerCase()}@test.local` } : null);
  app.use("/api/d5/v3", createD503Router(makeMockPool(), verifySessionToken));
  return app;
}

async function request(app, path, cookie = "valid=1") {
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { headers: cookie ? { Cookie: cookie } : {} });
    const body = await res.json();
    return { status: res.status, body };
  } finally {
    server.close();
  }
}

test("D5 Department Finance: Lab, Doctor, Nurse, Pharmacy, Radiology, Finance, Admin receive 200 with scoped totals", async () => {
  for (const [role, dept] of [
    ["Lab", "Lab"],
    ["Doctor", "OPD"],
    ["Nurse", "IPD"],
    ["Pharmacy", "Pharmacy"],
    ["Radiology", "Radiology"],
    ["Finance", "OT"],
    ["Admin", "Emergency"],
  ]) {
    const app = makeApp(role);
    const { status, body } = await request(app, `/api/d5/v3/department-finance?department=${dept}`);
    assert.equal(status, 200, `${role} should get 200`);
    assert.equal(body.ok, true);
    assert.equal(body.department, dept);
    assert.equal(body.totalChargesPaise, 75000);
    assert.equal(body.paidPaise, 50000);
    assert.equal(body.pendingPaise, 25000);
  }
});

test("D5 Department Finance: unauthorized role gets 403 and unauthenticated gets 401", async () => {
  const secApp = makeApp("Security");
  const r403 = await request(secApp, "/api/d5/v3/department-finance?department=Lab");
  assert.equal(r403.status, 403);

  const r401 = await request(secApp, "/api/d5/v3/department-finance?department=Lab", "");
  assert.equal(r401.status, 401);
});
