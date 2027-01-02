import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createRadiologyService } from "../server/radiology-service.mjs";

const migrationSql = fs.readFileSync(path.resolve("db/migrations/014_radiology_ris.sql"), "utf8");

test("Migration 014 defines radiology tables, safety screening check, and patient release gate", () => {
  for (const tbl of ["radiology_studies", "radiology_safety_screenings", "radiology_images", "radiology_reports"]) {
    assert.match(migrationSql, new RegExp(`CREATE TABLE IF NOT EXISTS ${tbl}\\b`));
  }
  assert.match(migrationSql, /chk_acquire_requires_safety/);
  assert.match(migrationSql, /chk_rad_patient_visible_requires_release/);
});

test("RIS blocks scan before safety screening, protects images, hides unreleased reports, and versions amendments", () => {
  const ris = createRadiologyService();
  assert.equal(ris.getPacsInfo().mode, "sandbox");
  const s = ris.scheduleStudy({ orderId: "ORD-401", patientId: "PAT-101", encounterId: "ENC-1", modality: "MRI", bodyRegion: "Brain", actorRole: "Lab" }).study;
  assert.equal(ris.acquireStudy({ studyId: s.studyId, actorRole: "Lab" }).status, 409);
  ris.recordSafetyScreening({ studyId: s.studyId, checklistSummary: "Clear", approved: true, actorRole: "Lab" });
  assert.equal(ris.acquireStudy({ studyId: s.studyId, actorRole: "Lab" }).ok, true);

  const img = ris.attachImage({ studyId: s.studyId, fileName: "mri.dcm", storageRef: "sandbox://mri.dcm", actorUserId: "USR-105", actorRole: "Lab" }).image;
  assert.equal(ris.getImageViewer({ imageId: img.imageId, actorRole: "Cashier" }).status, 403);
  assert.equal(ris.getImageViewer({ imageId: img.imageId, actorRole: "Patient", actorPatientId: "PAT-101" }).status, 403);

  const r1 = ris.createReport({ studyId: s.studyId, findings: "Initial", impression: "Normal", actorUserId: "USR-103", actorRole: "Doctor" }).report;
  ris.verifyReport({ reportId: r1.reportId, actorUserId: "USR-103", actorRole: "Doctor" });
  assert.equal(ris.listPatientReports("PAT-101").length, 0);
  ris.releaseReport({ reportId: r1.reportId, actorUserId: "USR-103", actorRole: "Doctor" });
  assert.equal(ris.listPatientReports("PAT-101").length, 1);
  assert.equal(ris.getImageViewer({ imageId: img.imageId, actorRole: "Patient", actorPatientId: "PAT-101" }).ok, true);

  const r2 = ris.amendReport({ reportId: r1.reportId, findings: "Addendum", impression: "Benign", reason: "Senior review", actorUserId: "USR-103", actorRole: "Doctor" }).report;
  assert.equal(r2.version, 2);
  assert.equal(ris.getReportRevisions(s.studyId).length, 2);
});
