import test from "node:test";
import assert from "node:assert/strict";
import { createEventEnvelope } from "../server/core/events.mjs";
import { createD3Router } from "../server/d3-clinical-ipd.mjs";

test("D3 frozen v1.0 EventEnvelope payloads validate cleanly", () => {
  const events = [
    ["admission.created", "ADM-1001", { patientId: "PAT-101" }],
    ["admission.discharged", "ADM-1001", { dischargeId: "DIS-1001" }],
    ["clinical.discharged", "DIS-1001", { independentOfPayment: true }],
    ["bed.occupied", "BED-ICU-01", { admissionId: "ADM-1001" }],
    ["bed.vacated", "BED-ICU-01", { reason: "discharge" }],
    ["bed.cleaning_ready", "BED-ICU-01", { admissionId: "ADM-1001" }],
    ["bed.cleaning_started", "BED-ICU-01", {}],
    ["bed.available", "BED-ICU-01", {}],
    ["bed.transferred", "TRN-1001", { fromBedId: "BED-G101", toBedId: "BED-ICU-01" }],
    ["emergency.temp_identity.created", "ER-1001", { tempPatientId: "TMP-ER-1001" }],
    ["emergency.temp_identity.reconciled", "ER-1001", { tempPatientId: "TMP-ER-1001", reconciledPatientId: "PAT-101" }],
  ];

  for (const [eventType, entityId, payload] of events) {
    const env = createEventEnvelope({
      eventType,
      source: "D3",
      entityId,
      actor: { role: "Doctor", userId: "USR-DOC" },
      payload,
    });
    assert.ok(env.eventId.startsWith("evt_"));
    assert.equal(env.eventType, eventType);
    assert.equal(env.version, "1.0");
    assert.equal(env.source, "D3");
    assert.equal(env.entityId, entityId);
    assert.deepEqual(env.payload, payload);
  }
});

test("D3 router mounts all expected clinical & IPD routes without mutating database", () => {
  const dummyPool = { query: async () => ({ rows: [], rowCount: 0 }), connect: async () => ({ query: async () => ({ rows: [], rowCount: 0 }), release: () => {} }) };
  const router = createD3Router(dummyPool, () => {});
  const paths = router.stack
    .filter((layer) => layer.route)
    .map((layer) => `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`);

  const expected = [
    "GET /d3/overview",
    "POST /d3/emergency",
    "POST /d3/emergency/temporary",
    "POST /d3/emergency/:id/reconcile",
    "PATCH /d3/emergency/:id",
    "POST /d3/admissions",
    "POST /d3/beds/transfer",
    "PATCH /d3/beds/:id/status",
    "POST /d3/nursing/vitals",
    "POST /d3/nursing/notes",
    "POST /d3/nursing/tasks",
    "PATCH /d3/nursing/tasks/:id",
    "POST /d3/ot",
    "PATCH /d3/ot/:id",
    "POST /d3/icu/observations",
    "POST /d3/discharges",
  ];

  for (const route of expected) {
    assert.ok(paths.includes(route), `Missing D3 route: ${route}`);
  }
});
