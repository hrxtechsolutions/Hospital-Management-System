import test from "node:test";
import assert from "node:assert/strict";

import {
  D4_CONTRACT_VERSION,
  D4_ID_PREFIXES,
  D4_OWNERSHIP_BOUNDARIES,
  D4_CHARGE_TRIGGERS,
  D4_EVENT_TYPES,
  isValidD4Id,
  canTransitionSpecimen,
  canTransitionResult,
  canReleaseResultToPatient,
  canTransitionDispense,
  isLotDispensable,
  validateStockLedgerEntry,
  buildD4ChargeEventKey,
} from "../src/contracts/diagnostics-pharmacy.ts";
import { allDepartments } from "../src/departments.ts";

test("D4-01 ownership declaration matches 40 department entries and contract version", () => {
  assert.equal(D4_CONTRACT_VERSION, "1.0.0");
  assert.equal(D4_OWNERSHIP_BOUNDARIES.domain, "D4");
  assert.equal(D4_OWNERSHIP_BOUNDARIES.peerReviewer, "D5");
  assert.equal(D4_OWNERSHIP_BOUNDARIES.departmentEntryCount, 40);

  const d4Depts = allDepartments.filter(
    (d) =>
      d.categoryId === 3 ||
      d.categoryId === 4 ||
      d.categoryId === 13 ||
      d.id === 133,
  );
  assert.equal(d4Depts.length, 40);
});

test("D4-01 ID validators accept canonical prefixes and reject malformed IDs", () => {
  assert.equal(isValidD4Id("LAB-301", "diagnosticOrder"), true);
  assert.equal(isValidD4Id("RX-2001", "prescriptionRef"), true);
  assert.equal(isValidD4Id("ACC-5001", "specimenAccession"), true);
  assert.equal(isValidD4Id("RES-7001", "diagnosticResult"), true);
  assert.equal(isValidD4Id("STD-1001", "radiologyStudy"), true);
  assert.equal(isValidD4Id("BG-104", "bloodUnit"), true);
  assert.equal(isValidD4Id("DSP-3001", "dispenseFulfilment"), true);
  assert.equal(isValidD4Id("ITM-001", "inventoryItem"), true);
  assert.equal(isValidD4Id("LOT-B110-001", "inventoryLot"), true);
  assert.equal(isValidD4Id("GRN-9001", "goodsReceipt"), true);
  assert.equal(isValidD4Id("LED-10001", "stockLedgerEntry"), true);
  assert.equal(isValidD4Id("ACK-401", "resultAcknowledgement"), true);
  assert.equal(isValidD4Id("ESC-501", "criticalEscalation"), true);
  assert.equal(isValidD4Id("CHG-601", "chargeEvent"), true);

  assert.equal(isValidD4Id("BAD-101", "specimenAccession"), false);
  assert.equal(isValidD4Id("ACC-12", "specimenAccession"), false);
  assert.ok(Object.keys(D4_ID_PREFIXES).length >= 15);
});

test("D4-01 specimen/accession lifecycle enforces valid transitions and recollection", () => {
  assert.equal(canTransitionSpecimen("ordered", "collected"), true);
  assert.equal(canTransitionSpecimen("collected", "rejected"), true);
  assert.equal(canTransitionSpecimen("rejected", "recollected"), true);
  assert.equal(canTransitionSpecimen("recollected", "received"), true);
  assert.equal(canTransitionSpecimen("received", "processing"), true);
  assert.equal(canTransitionSpecimen("processing", "completed"), true);

  assert.equal(canTransitionSpecimen("ordered", "completed"), false);
  assert.equal(canTransitionSpecimen("rejected", "completed"), false);
  assert.equal(canTransitionSpecimen("completed", "collected"), false);
});

test("D4-01 result lifecycle separates verified, released, acknowledged and blocks unverified patient view", () => {
  assert.equal(canTransitionResult("draft", "entered"), true);
  assert.equal(canTransitionResult("entered", "verified"), true);
  assert.equal(canTransitionResult("verified", "released"), true);
  assert.equal(canTransitionResult("released", "acknowledged"), true);
  assert.equal(canTransitionResult("released", "amended"), true);
  assert.equal(canTransitionResult("amended", "verified"), true);

  assert.equal(canTransitionResult("entered", "released"), false);
  assert.equal(canTransitionResult("draft", "verified"), false);

  assert.equal(
    canReleaseResultToPatient({ state: "entered", verifiedByUserId: undefined, verifiedAt: undefined }),
    false,
  );
  assert.equal(
    canReleaseResultToPatient({ state: "verified", verifiedByUserId: "USR-105", verifiedAt: undefined }),
    false,
  );
  assert.equal(
    canReleaseResultToPatient({ state: "verified", verifiedByUserId: "USR-105", verifiedAt: "2026-12-30T10:00:00Z" }),
    true,
  );
});

test("D4-01 dispense fulfilment and lot guardrails block expired, recalled, quarantined and short stock", () => {
  assert.equal(canTransitionDispense("queued", "verified_by_pharmacist"), true);
  assert.equal(canTransitionDispense("verified_by_pharmacist", "partially_dispensed"), true);
  assert.equal(canTransitionDispense("partially_dispensed", "dispensed"), true);
  assert.equal(canTransitionDispense("dispensed", "returned"), true);
  assert.equal(canTransitionDispense("queued", "dispensed"), false);

  const today = "2026-12-30";
  assert.equal(
    isLotDispensable({ status: "active", expiryDate: "2027-06-30", quantityOnHand: 20 }, 5, today).ok,
    true,
  );
  assert.equal(
    isLotDispensable({ status: "expired", expiryDate: "2026-12-01", quantityOnHand: 20 }, 5, today).ok,
    false,
  );
  assert.equal(
    isLotDispensable({ status: "active", expiryDate: "2026-12-01", quantityOnHand: 20 }, 5, today).ok,
    false,
  );
  assert.equal(
    isLotDispensable({ status: "recalled", expiryDate: "2027-06-30", quantityOnHand: 20 }, 5, today).ok,
    false,
  );
  assert.equal(
    isLotDispensable({ status: "quarantined", expiryDate: "2027-06-30", quantityOnHand: 20 }, 5, today).ok,
    false,
  );
  assert.equal(
    isLotDispensable({ status: "active", expiryDate: "2027-06-30", quantityOnHand: 3 }, 5, today).ok,
    false,
  );
});

test("D4-01 stock ledger entries enforce idempotency key, non-zero delta, and non-negative balance", () => {
  const valid = {
    ledgerEntryId: "LED-1001",
    idempotencyKey: "GRN:GRN-100:LOT-001",
    branchId: "BR-01",
    storeLocationId: "LOC-001",
    itemId: "ITM-001",
    lotId: "LOT-001",
    movementType: "grn_receipt",
    quantityDelta: 50,
    balanceAfter: 50,
    sourceEntityType: "grn",
    sourceEntityId: "GRN-100",
    performedByUserId: "USR-106",
    occurredAt: "2026-12-30T10:30:00Z",
  };
  assert.equal(validateStockLedgerEntry(valid).ok, true);
  assert.equal(validateStockLedgerEntry({ ...valid, idempotencyKey: " " }).ok, false);
  assert.equal(validateStockLedgerEntry({ ...valid, quantityDelta: 0 }).ok, false);
  assert.equal(validateStockLedgerEntry({ ...valid, balanceAfter: -1 }).ok, false);
});

test("D4-01 charge event keys are deterministic and agreed across triggers", () => {
  const k1 = buildD4ChargeEventKey("diagnostic_result_released", "lab-301", "res-701");
  const k2 = buildD4ChargeEventKey("diagnostic_result_released", "LAB-301", "RES-701");
  assert.equal(k1, "D4:diagnostic_result_released:LAB-301:RES-701");
  assert.equal(k1, k2);
  assert.ok(D4_CHARGE_TRIGGERS.includes("pharmacy_dispense_completed"));
  assert.ok(D4_CHARGE_TRIGGERS.includes("pharmacy_dispense_returned"));
  assert.equal(D4_EVENT_TYPES.criticalResultEscalated, "d4.result.critical_escalated");
});
