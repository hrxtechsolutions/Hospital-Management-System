import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createLisService, SIGNED_ORDER_FIXTURES } from "../server/lis-service.mjs";

const migrationSql = fs.readFileSync(
  path.resolve("db/migrations/008_lis_specimen_accession.sql"),
  "utf8",
);

test("Migration 008 defines specimen_accessions, event history, unique barcode, and safety constraints", () => {
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS specimen_accessions\b/);
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS specimen_accession_events\b/);
  assert.match(migrationSql, /barcode TEXT NOT NULL UNIQUE/);
  assert.match(migrationSql, /chk_rejected_requires_reason/);
  assert.match(migrationSql, /chk_recollected_links_previous/);
  assert.match(migrationSql, /REFERENCES diagnostic_medication_orders\(order_id\)/);
  assert.match(migrationSql, /REFERENCES specimen_accessions\(accession_id\)/);
});

test("LIS accession links to signed order fixture, preserves orderId, and routes collection center", () => {
  const lis = createLisService();
  assert.equal(lis.listSignedOrders("Lab").orders.length, SIGNED_ORDER_FIXTURES.length);

  const created = lis.createAccession({
    orderId: "LAB-301",
    barcode: "bc-301-01",
    specimenType: "Whole Blood (EDTA)",
    collectionCenter: "Diagnostic Sample Desk",
    targetLab: "Central Laboratory",
    actorUserId: "USR-105",
    actorRole: "Lab",
  });
  assert.equal(created.ok, true);
  assert.equal(created.accession.orderId, "LAB-301");
  assert.equal(created.accession.barcode, "BC-301-01");

  const collected = lis.collectSpecimen({ accessionId: created.accession.accessionId, actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(collected.ok, true);
  assert.equal(collected.accession.state, "collected");

  const routed = lis.routeSpecimen({ accessionId: created.accession.accessionId, collectionCenter: "Diagnostic Sample Desk", targetLab: "Central Laboratory", actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(routed.ok, true);
  assert.equal(lis.getHistory(created.accession.accessionId).length, 3);
});

test("LIS rejects duplicate barcodes and unauthorized edits", () => {
  const lis = createLisService();
  const first = lis.createAccession({ orderId: "LAB-301", barcode: "BC-DUP-100", specimenType: "Blood", actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(first.ok, true);

  const duplicate = lis.createAccession({ orderId: "LAB-302", barcode: "bc-dup-100", specimenType: "Serum", actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.status, 409);

  for (const badRole of ["Patient", "Cashier", "Pharmacy"]) {
    assert.equal(lis.createAccession({ orderId: "LAB-302", barcode: `BC-BAD-${badRole}`, specimenType: "Serum", actorUserId: "USR-999", actorRole: badRole }).status, 403);
    assert.equal(lis.collectSpecimen({ accessionId: first.accession.accessionId, actorUserId: "USR-999", actorRole: badRole }).status, 403);
  }
});

test("LIS reject requires reason and recollect preserves order ID and full history", () => {
  const lis = createLisService();
  const created = lis.createAccession({ orderId: "LAB-302", barcode: "BC-302-A", specimenType: "Serum", actorUserId: "USR-105", actorRole: "Lab" });
  lis.collectSpecimen({ accessionId: created.accession.accessionId, actorUserId: "USR-105", actorRole: "Lab" });

  assert.equal(lis.rejectSpecimen({ accessionId: created.accession.accessionId, reason: "   ", actorUserId: "USR-105", actorRole: "Lab" }).status, 400);

  const rejected = lis.rejectSpecimen({ accessionId: created.accession.accessionId, reason: "Hemolyzed sample", actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(rejected.accession.state, "rejected");

  const recollected = lis.recollectSpecimen({ previousAccessionId: created.accession.accessionId, newBarcode: "BC-302-B", actorUserId: "USR-105", actorRole: "Lab" });
  assert.equal(recollected.ok, true);
  assert.equal(recollected.accession.orderId, "LAB-302");
  assert.equal(recollected.accession.previousAccessionId, created.accession.accessionId);
  assert.equal(lis.getAccession(created.accession.accessionId).state, "rejected");
});
