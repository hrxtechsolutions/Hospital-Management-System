import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createLisResultsService, computeResultFlag } from "../server/lis-results-service.mjs";

const migrationSql = fs.readFileSync(path.resolve("db/migrations/013_lis_results_and_escalations.sql"), "utf8");

test("Migration 013 defines panels, results, acknowledgements, escalations, and release safety check", () => {
  for (const tbl of ["lab_test_panels", "diagnostic_results", "result_acknowledgements", "critical_result_escalations"]) {
    assert.match(migrationSql, new RegExp(`CREATE TABLE IF NOT EXISTS ${tbl}\\b`));
  }
  assert.match(migrationSql, /chk_patient_visible_requires_release/);
  assert.match(migrationSql, /chk_amendment_requires_previous/);
});

test("Lab-configured panels compute normal, low, high, and critical flags automatically", () => {
  const lis = createLisResultsService();
  const custom = lis.configurePanel({ panelCode: "K-SERUM", analyteName: "Serum Potassium", units: "mmol/L", normalLow: 3.5, normalHigh: 5.1, criticalLow: 2.5, criticalHigh: 6.2, actorRole: "Lab" });
  assert.equal(computeResultFlag(4.2, custom.panel), "normal");
  assert.equal(computeResultFlag(3.1, custom.panel), "low");
  assert.equal(computeResultFlag(5.5, custom.panel), "high");
  assert.equal(computeResultFlag(6.5, custom.panel), "critical");
  assert.equal(lis.configurePanel({ panelCode: "X", analyteName: "X", units: "u", normalLow: 1, normalHigh: 2, actorRole: "Patient" }).status, 403);
});

test("Unverified and verified-but-unreleased results stay hidden from patients until authorized release", () => {
  const lis = createLisResultsService();
  const entered = lis.enterResult({ orderId: "ORD-301", panelCode: "CBC-HB", patientId: "PAT-101", encounterId: "ENC-1", resultValue: "13.5", actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(lis.listPatientResults("PAT-101").length, 0);
  assert.equal(lis.releaseResult({ resultId: entered.result.resultId, actorUserId: "USR-105", actorRole: "Lab" }).status, 409);
  assert.equal(lis.verifyResult({ resultId: entered.result.resultId, actorUserId: "USR-105", actorRole: "Lab" }).result.visibleToPatient, false);
  assert.equal(lis.listPatientResults("PAT-101").length, 0);
  assert.equal(lis.releaseResult({ resultId: entered.result.resultId, actorUserId: "USR-105", actorRole: "Lab" }).result.visibleToPatient, true);
  assert.equal(lis.listPatientResults("PAT-101").length, 1);
});

test("Amendments are versioned and critical results stay escalated until acknowledged", () => {
  const lis = createLisResultsService();
  const entered = lis.enterResult({ orderId: "ORD-302", panelCode: "CBC-HB", patientId: "PAT-102", encounterId: "ENC-2", resultValue: "5.8", actorUserId: "USR-105", actorRole: "Lab" });
  const verified = lis.verifyResult({ resultId: entered.result.resultId, actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(verified.escalation.status, "open");
  assert.equal(lis.getEscalationQueue({ onlyOpen: true }).length, 1);
  assert.equal(lis.acknowledgeResult({ resultId: entered.result.resultId, clinicalActionNote: "seen", actorUserId: "USR-999", actorRole: "Patient" }).status, 403);
  lis.acknowledgeResult({ resultId: entered.result.resultId, clinicalActionNote: "Urgent repeat CBC ordered", actorUserId: "USR-103", actorRole: "Doctor" });
  assert.equal(lis.getEscalationQueue({ onlyOpen: true }).length, 0);

  const amended = lis.amendResult({ resultId: entered.result.resultId, newResultValue: "6.2", reason: "Recheck", actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(amended.result.version, 2);
  assert.equal(lis.getResultVersions("ORD-302").length, 2);
});
