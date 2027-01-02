import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createBloodBankService } from "../server/blood-bank-service.mjs";

const migrationSql = fs.readFileSync(path.resolve("db/migrations/015_blood_bank.sql"), "utf8");

test("Migration 015 defines blood bank tables and human compatibility rule", () => {
  for (const tbl of ["blood_donors", "blood_units", "blood_compatibility_checks", "blood_transfusion_events"]) {
    assert.match(migrationSql, new RegExp(`CREATE TABLE IF NOT EXISTS ${tbl}\\b`));
  }
  assert.match(migrationSql, /verification_mode = 'human_approved'/);
});

test("Blood bank blocks consentless collection, automated approval, unscreened issue, and traces lifecycle", () => {
  const bb = createBloodBankService({ todayIso: "2027-01-05" });
  const nc = bb.registerDonor({ fullName: "Ravi", bloodGroup: "O+", consentSigned: false, actorRole: "Lab" }).donor;
  assert.equal(bb.collectUnit({ donorId: nc.donorId, unitCode: "U1", component: "Red cells", expiryDate: "2027-02-15", actorUserId: "USR-105", actorRole: "Lab" }).status, 409);

  const d = bb.registerDonor({ fullName: "Meena", bloodGroup: "O+", consentSigned: true, actorRole: "Lab" }).donor;
  const u = bb.collectUnit({ donorId: d.donorId, unitCode: "U2", component: "Red cells", expiryDate: "2027-02-15", actorUserId: "USR-105", actorRole: "Lab" }).unit;
  assert.equal(bb.issueUnit({ unitId: u.unitId, patientId: "PAT-101", actorUserId: "USR-105", actorRole: "Lab" }).status, 409);
  bb.recordScreening({ unitId: u.unitId, screeningStatus: "cleared", actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(bb.verifyCompatibility({ unitId: u.unitId, patientId: "PAT-101", encounterId: "E1", result: "compatible", notes: "auto", automated: true, actorUserId: "USR-103", actorRole: "Doctor" }).status, 400);
  bb.verifyCompatibility({ unitId: u.unitId, patientId: "PAT-101", encounterId: "E1", result: "compatible", notes: "Crossmatch ok", actorUserId: "USR-103", actorRole: "Doctor" });
  bb.reserveUnit({ unitId: u.unitId, patientId: "PAT-101", actorUserId: "USR-105", actorRole: "Lab" });
  bb.issueUnit({ unitId: u.unitId, patientId: "PAT-101", actorUserId: "USR-105", actorRole: "Lab" });
  bb.recordTransfusion({ unitId: u.unitId, patientId: "PAT-101", actorUserId: "USR-104", actorRole: "Nurse" });
  bb.reportReaction({ unitId: u.unitId, patientId: "PAT-101", severity: "mild", details: "Itching", actorUserId: "USR-104", actorRole: "Nurse" });
  assert.equal(bb.getUnitTrace(u.unitId).length, 7);
});
