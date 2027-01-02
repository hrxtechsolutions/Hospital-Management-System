import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createPharmacyMasterService } from "../server/pharmacy-master-service.mjs";

const migrationSql = fs.readFileSync(path.resolve("db/migrations/016_pharmacy_medicine_master.sql"), "utf8");

test("Migration 016 defines medicine master, drug restrictions, and store transfer tables", () => {
  for (const tbl of ["medicine_master", "drug_restrictions", "store_transfer_requests"]) {
    assert.match(migrationSql, new RegExp(`CREATE TABLE IF NOT EXISTS ${tbl}\\b`));
  }
  assert.match(migrationSql, /chk_transfer_verify_required/);
});

test("FEFO excludes expired/recalled lots and pharmacist-verified transfer balances stock", () => {
  const pharm = createPharmacyMasterService({ todayIso: "2027-01-06" });
  pharm.addLot({ itemId: "ITM-101", batchCode: "EXP", expiryDate: "2026-12-01", storeBinId: "BIN-1", quantityOnHand: 50, actorRole: "Pharmacy" });
  pharm.addLot({ itemId: "ITM-101", batchCode: "REC", expiryDate: "2027-02-01", storeBinId: "BIN-1", quantityOnHand: 50, status: "recalled", actorRole: "Pharmacy" });
  const fefoLot = pharm.addLot({ itemId: "ITM-101", batchCode: "FEFO", expiryDate: "2027-05-01", storeBinId: "BIN-1", quantityOnHand: 100, actorRole: "Pharmacy" }).lot;
  pharm.addLot({ itemId: "ITM-101", batchCode: "LATE", expiryDate: "2028-01-01", storeBinId: "BIN-1", quantityOnHand: 50, actorRole: "Pharmacy" });

  assert.equal(pharm.suggestFefoLots({ itemId: "ITM-101", requiredQty: 10 }).recommendedLot.lotId, fefoLot.lotId);

  const trf = pharm.requestTransfer({ itemId: "ITM-101", sourceLotId: fefoLot.lotId, targetBranchId: "BR-02", targetStoreBinId: "BIN-2", quantity: 35, actorUserId: "USR-106", actorRole: "Pharmacy" }).transfer;
  assert.equal(pharm.verifyAndCompleteTransfer({ transferId: trf.transferId, actorUserId: "USR-999", actorRole: "Cashier" }).status, 403);
  const done = pharm.verifyAndCompleteTransfer({ transferId: trf.transferId, actorUserId: "USR-106", actorRole: "Pharmacy" });
  assert.equal(done.sourceLot.quantityOnHand, 65);
  assert.equal(done.targetLot.quantityOnHand, 35);
  assert.equal(pharm.getItemTotalBalance("ITM-101"), 250);
  assert.equal(pharm.getLedger().length, 2);
});
