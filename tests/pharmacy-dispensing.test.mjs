import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createDispensingService } from "../server/dispensing-service.mjs";

const migrationSql = fs.readFileSync(path.resolve("db/migrations/017_pharmacy_dispensing.sql"), "utf8");

test("Migration 017 defines dispensing, returns, refill reviews, and clinician substitution rule", () => {
  for (const tbl of ["dispense_records", "dispense_returns", "refill_reviews"]) {
    assert.match(migrationSql, new RegExp(`CREATE TABLE IF NOT EXISTS ${tbl}\\b`));
  }
  assert.match(migrationSql, /chk_substitution_requires_clinician/);
  assert.match(migrationSql, /idempotency_key TEXT NOT NULL UNIQUE/);
  assert.match(migrationSql, /charge_event_key TEXT NOT NULL UNIQUE/);
});

test("Dispensing integrates live D2 prescription shape, blocks double-dispense, and publishes MAR + D5 events", () => {
  const svc = createDispensingService({ todayIso: "2027-01-07" });
  // Real D2 `d2_prescriptions` row shape from server/d2-patient-opd.mjs
  svc.seedPrescription({
    id: "RX-2001",
    encounter_id: "ENC-501",
    patient_id: "PAT-101",
    doctor_id: "USR-103",
    medication_name: "Amoxicillin 500mg",
    dosage: "500mg",
    route: "Oral",
    frequency: "TID",
    duration_days: 5,
    quantity: 15,
    instructions: "After food",
  });
  svc.seedLot({ lotId: "LOT-101", itemId: "ITM-101", batchCode: "AMX-27A", expiryDate: "2027-10-31", quantityOnHand: 30, status: "active" });

  // Partial fill (10 of 15)
  const part = svc.dispense({
    idempotencyKey: "DSP-KEY-1",
    prescriptionId: "RX-2001",
    lotId: "LOT-101",
    quantity: 10,
    counsellingCompleted: true,
    counsellingNotes: "Complete full 5-day course",
    actorUserId: "USR-106",
    actorRole: "Pharmacy",
  });
  assert.equal(part.ok, true);
  assert.equal(part.dispense.state, "partially_dispensed");
  assert.equal(part.lot.quantityOnHand, 20);

  // Duplicate idempotency key blocked (NO double dispense!)
  assert.equal(
    svc.dispense({ idempotencyKey: "DSP-KEY-1", prescriptionId: "RX-2001", lotId: "LOT-101", quantity: 5, actorUserId: "USR-106", actorRole: "Pharmacy" }).status,
    409,
  );

  // Substitution blocked without clinician approval
  assert.equal(
    svc.dispense({ idempotencyKey: "DSP-KEY-SUB", prescriptionId: "RX-2001", lotId: "LOT-101", quantity: 5, isSubstitution: true, actorUserId: "USR-106", actorRole: "Pharmacy" }).status,
    409,
  );

  // Remaining 5 dispensed with clinician-approved substitution -> fully dispensed
  const rest = svc.dispense({
    idempotencyKey: "DSP-KEY-2",
    prescriptionId: "RX-2001",
    lotId: "LOT-101",
    quantity: 5,
    isSubstitution: true,
    clinicianApprovedBy: "USR-103",
    actorUserId: "USR-106",
    actorRole: "Pharmacy",
  });
  assert.equal(rest.ok, true);
  assert.equal(rest.dispense.state, "dispensed");
  assert.equal(rest.lot.quantityOnHand, 15);
  assert.equal(svc.getMarEvents().length, 2);
  assert.equal(svc.getChargeEvents().length, 2);

  // Over-dispense beyond prescribed quantity blocked
  assert.equal(
    svc.dispense({ idempotencyKey: "DSP-KEY-3", prescriptionId: "RX-2001", lotId: "LOT-101", quantity: 1, actorUserId: "USR-106", actorRole: "Pharmacy" }).status,
    409,
  );

  // Reconciliation trace keeps Prescribed (D2) vs Dispensed (D4) vs MAR (D3) distinct
  const trace = svc.getReconciliationTrace("RX-2001");
  assert.equal(trace.prescribed.stage, "signed_prescription");
  assert.equal(trace.dispensed.length, 2);
  assert.equal(trace.administeredStage, "owned_by_d3_mar");
});

test("Dispense returns restore exact batch stock and emit D5 credit event; ineligible refill blocked", () => {
  const svc = createDispensingService({ todayIso: "2027-01-07" });
  svc.seedPrescription({ id: "RX-2002", encounter_id: "ENC-502", patient_id: "PAT-102", doctor_id: "USR-103", medication_name: "Paracetamol", dosage: "650mg", quantity: 10 });
  svc.seedLot({ lotId: "LOT-102", itemId: "ITM-102", batchCode: "PCM-27A", expiryDate: "2028-01-01", quantityOnHand: 20, status: "active" });

  const d = svc.dispense({ idempotencyKey: "K-10", prescriptionId: "RX-2002", lotId: "LOT-102", quantity: 10, actorUserId: "USR-106", actorRole: "Pharmacy" }).dispense;
  assert.equal(svc.getLot("LOT-102").quantityOnHand, 10);

  const ret = svc.returnDispense({ dispenseId: d.dispenseId, quantity: 4, reason: "Unused tablets returned", actorUserId: "USR-106", actorRole: "Pharmacy" });
  assert.equal(ret.ok, true);
  assert.equal(ret.lot.quantityOnHand, 14);
  assert.equal(svc.getChargeEvents()[1].direction, "credit");

  // Ineligible refill cannot be approved
  assert.equal(
    svc.reviewRefill({ prescriptionId: "RX-2002", eligible: false, decision: "approved", reviewNotes: "too early", actorUserId: "USR-106", actorRole: "Pharmacy" }).status,
    409,
  );
  assert.equal(
    svc.reviewRefill({ prescriptionId: "RX-2002", eligible: true, decision: "approved", reviewNotes: "ok", actorUserId: "USR-106", actorRole: "Pharmacy" }).ok,
    true,
  );
});
