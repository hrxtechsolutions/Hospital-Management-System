import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createD2Router } from "../server/d2-patient-opd.mjs";

function makeMockPool() {
  const chargeInserts = [];
  return {
    chargeInserts,
    async query(sql, params) {
      if (sql.includes("nextval('d2_ord_seq')")) return { rows: [{ n: 101 }] };
      if (sql.includes("UPDATE opd_encounters")) {
        return { rowCount: 1, rows: [{ id: params[8], patient_id: "PT-1", status: params[6] ? "Completed" : "InProgress" }] };
      }
      if (sql.includes("INSERT INTO d2_clinical_orders")) {
        return { rows: [{ id: params[0], encounter_id: params[1], patient_id: params[2], category: params[4], test_name: params[5] }] };
      }
      if (sql.includes("INSERT INTO d5_charge_events")) {
        chargeInserts.push({ id: params[0], encounterId: params[1], sourceId: params[2], sourceType: params[3], patientId: params[4], serviceCode: params[5] });
        return { rows: [] };
      }
      return { rows: [] };
    },
  };
}

function makeApp(pool) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.auth = { userId: "DOC-1", role: "Doctor" };
    req.hmsActor = { userId: "DOC-1", role: "Doctor", activeRole: "Doctor", roles: ["Doctor"] };
    req.hmsRole = "Doctor";
    next();
  });
  app.use("/api/d2", createD2Router(pool, () => {}));
  return app;
}

async function postJson(app, path, body) {
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-hms-role": "Doctor" },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

test("Route Integration: signed OPD consultation automatically creates d5_charge_events, unsigned does not", async () => {
  const pool = makeMockPool();
  const app = makeApp(pool);

  const unsigned = await postJson(app, "/api/d2/encounters/ENC-1/consult", { chiefComplaint: "Fever", sign: false });
  assert.equal(unsigned.status, 200);
  assert.equal(pool.chargeInserts.length, 0);

  const signed = await postJson(app, "/api/d2/encounters/ENC-1/consult", { chiefComplaint: "Fever", sign: true });
  assert.equal(signed.status, 200);
  assert.equal(pool.chargeInserts.length, 1);
  assert.equal(pool.chargeInserts[0].encounterId, "ENC-1");
});

test("Route Integration: Lab and Radiology orders automatically create d5_charge_events", async () => {
  const pool = makeMockPool();
  const app = makeApp(pool);

  const lab = await postJson(app, "/api/d2/encounters/ENC-2/orders", { patientId: "PT-2", category: "Laboratory", testName: "CBC" });
  assert.equal(lab.status, 201);
  assert.equal(pool.chargeInserts.length, 1);
  assert.equal(pool.chargeInserts[0].sourceId, "ORD-101");

  const rad = await postJson(app, "/api/d2/encounters/ENC-2/orders", { patientId: "PT-2", category: "Radiology", testName: "X-Ray Chest" });
  assert.equal(rad.status, 201);
  assert.equal(pool.chargeInserts.length, 2);
  assert.equal(pool.chargeInserts[1].sourceId, "ORD-101");
});
