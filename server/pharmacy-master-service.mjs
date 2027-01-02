/**
 * Pharmacy Medicine Master, Batch/Lot, Expiry, FEFO Suggestion,
 * Drug Restrictions & Pharmacist-Verified Store/Branch Transfers.
 * Day 07 (D4-07)
 */
import express from "express";
import { isLotDispensable } from "../shared/diagnostics-pharmacy/contracts.ts";

const PHARMACIST_ROLES = new Set(["Pharmacy", "Admin"]);
const fail = (status, error) => ({ ok: false, status, error });
const requirePharmacist = (role, action) =>
  PHARMACIST_ROLES.has(role) ? null : fail(403, `Role '${role || "Unknown"}' is not authorized to ${action}.`);

export function createPharmacyMasterService(options = {}) {
  const medicines = new Map(), lots = new Map(), transfers = new Map(), ledger = [];
  let medSeq = 101, lotSeq = 201, trfSeq = 301, ledSeq = 501;
  const todayIso = () => options.todayIso ?? new Date().toISOString().slice(0, 10);

  function addMedicine({ itemId, genericName, brandName = "", dosageForm, strength, route, restrictionLevel = "standard", actorRole }) {
    const d = requirePharmacist(actorRole, "add medicine"); if (d) return d;
    const medicineId = `MED-${medSeq++}`;
    const med = { medicineId, itemId, genericName, brandName, dosageForm, strength, route, restrictionLevel, requiresPharmacistVerify: restrictionLevel !== "otc", status: "active" };
    medicines.set(medicineId, med);
    return { ok: true, status: 201, medicine: { ...med } };
  }

  function addLot({ itemId, batchCode, expiryDate, branchId = "BR-01", storeBinId, quantityOnHand, status = "active", actorRole }) {
    const d = requirePharmacist(actorRole, "add lot"); if (d) return d;
    const lotId = `LOT-${lotSeq++}`;
    const lot = { lotId, itemId, batchCode: String(batchCode).toUpperCase(), expiryDate, branchId, storeBinId, quantityOnHand, status };
    lots.set(lotId, lot);
    return { ok: true, status: 201, lot: { ...lot } };
  }

  function suggestFefoLots({ itemId, branchId = null, storeBinId = null, requiredQty = 1 }) {
    const today = todayIso();
    const eligible = Array.from(lots.values())
      .filter((l) => l.itemId === itemId && (!branchId || l.branchId === branchId) && (!storeBinId || l.storeBinId === storeBinId))
      .filter((l) => isLotDispensable(l, 1, today).ok)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    const rec = eligible.find((l) => l.quantityOnHand >= requiredQty) || null;
    return { ok: true, status: 200, recommendedLot: rec ? { ...rec } : null, allEligibleLots: eligible.map((l) => ({ ...l })) };
  }

  function requestTransfer({ itemId, sourceLotId, targetBranchId, targetStoreBinId, quantity, actorUserId, actorRole }) {
    const d = requirePharmacist(actorRole, "request transfer"); if (d) return d;
    const src = lots.get(sourceLotId); if (!src || src.itemId !== itemId) return fail(404, "Source lot not found.");
    const check = isLotDispensable(src, quantity, todayIso()); if (!check.ok) return fail(409, check.reason);
    const transferId = `TRF-${trfSeq++}`;
    const trf = { transferId, itemId, sourceLotId, sourceBranchId: src.branchId, sourceStoreBinId: src.storeBinId, targetBranchId, targetStoreBinId, quantity, status: "requested", requestedByUserId: actorUserId, verifiedByPharmacistId: null };
    transfers.set(transferId, trf);
    return { ok: true, status: 201, transfer: { ...trf } };
  }

  function verifyAndCompleteTransfer({ transferId, actorUserId, actorRole }) {
    const d = requirePharmacist(actorRole, "verify transfer"); if (d) return d;
    const trf = transfers.get(transferId); if (!trf || trf.status !== "requested") return fail(409, "Transfer unavailable.");
    const src = lots.get(trf.sourceLotId);
    const check = isLotDispensable(src, trf.quantity, todayIso()); if (!check.ok) return fail(409, check.reason);
    src.quantityOnHand -= trf.quantity;
    let tgt = Array.from(lots.values()).find((l) => l.itemId === trf.itemId && l.batchCode === src.batchCode && l.branchId === trf.targetBranchId && l.storeBinId === trf.targetStoreBinId);
    if (!tgt) {
      const lotId = `LOT-${lotSeq++}`;
      tgt = { lotId, itemId: trf.itemId, batchCode: src.batchCode, expiryDate: src.expiryDate, branchId: trf.targetBranchId, storeBinId: trf.targetStoreBinId, quantityOnHand: 0, status: "active" };
      lots.set(lotId, tgt);
    }
    tgt.quantityOnHand += trf.quantity;
    trf.status = "completed"; trf.verifiedByPharmacistId = actorUserId;
    ledger.push(
      { ledgerEntryId: `LED-${ledSeq++}`, movementType: "transfer_out", quantityDelta: -trf.quantity, balanceAfter: src.quantityOnHand, lotId: src.lotId },
      { ledgerEntryId: `LED-${ledSeq++}`, movementType: "transfer_in", quantityDelta: trf.quantity, balanceAfter: tgt.quantityOnHand, lotId: tgt.lotId },
    );
    return { ok: true, status: 200, transfer: { ...trf }, sourceLot: { ...src }, targetLot: { ...tgt } };
  }

  return {
    addMedicine, addLot, suggestFefoLots, requestTransfer, verifyAndCompleteTransfer,
    getItemTotalBalance: (itemId) => Array.from(lots.values()).filter((l) => l.itemId === itemId).reduce((s, l) => s + l.quantityOnHand, 0),
    getLedger: () => ledger.map((e) => ({ ...e })),
  };
}

export function createPharmacyMasterRouter(service = createPharmacyMasterService()) {
  const router = express.Router();
  const send = (res, out) => res.status(out.status).json(out);
  router.post("/medicines", (req, res) => send(res, service.addMedicine({ ...req.body, actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/lots", (req, res) => send(res, service.addLot({ ...req.body, actorRole: req.header("x-role") || req.body?.actorRole })));
  router.get("/items/:itemId/fefo", (req, res) => send(res, service.suggestFefoLots({ itemId: req.params.itemId, requiredQty: Number(req.query.qty || 1) })));
  router.post("/transfers", (req, res) => send(res, service.requestTransfer({ ...req.body, actorUserId: req.header("x-user-id") || "USR-106", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/transfers/:id/verify", (req, res) => send(res, service.verifyAndCompleteTransfer({ transferId: req.params.id, actorUserId: req.header("x-user-id") || "USR-106", actorRole: req.header("x-role") || req.body?.actorRole })));
  return router;
}
