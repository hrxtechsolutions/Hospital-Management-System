/**
 * Pharmacy Dispensing Service — Linked directly to D2 `d2_prescriptions` (RX-*).
 * Day 08 (D4-08)
 *
 * Enforces:
 *   - Full, partial, and substitution dispensing (substitution requires pharmacist + clinician approval).
 *   - Atomic stock decrement with idempotency key (NO double-dispensing).
 *   - Pharmacist counselling & eligible refill review.
 *   - Returns & reversals restoring exact batch stock with D5 credit event key.
 *   - Publishes `d4.pharmacy.dispensed` event to MAR (D3).
 *   - Keeps Prescribed (D2) vs. Dispensed (D4) vs. Administered/MAR (D3) independently traceable.
 */
import express from "express";
import {
  isLotDispensable,
  buildD4ChargeEventKey,
  D4_EVENT_TYPES,
  D4_CONTRACT_VERSION,
} from "../shared/diagnostics-pharmacy/contracts.ts";

const PHARMACIST_ROLES = new Set(["Pharmacy", "Admin"]);
const fail = (status, error) => ({ ok: false, status, error });
const requirePharmacist = (role, action) =>
  PHARMACIST_ROLES.has(role) ? null : fail(403, `Role '${role || "Unknown"}' is not authorized to ${action}.`);

/**
 * Normalizes a live D2 `d2_prescriptions` row into D4 dispensing format.
 */
export function normalizeD2Prescription(row) {
  return {
    prescriptionId: row.id,
    encounterId: row.encounter_id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    medicationName: row.medication_name,
    dosage: row.dosage,
    route: row.route || "Oral",
    frequency: row.frequency,
    durationDays: Number(row.duration_days || 5),
    quantity: Number(row.quantity || 1),
    instructions: row.instructions || "",
    lifecycleStage: "signed_prescription",
  };
}

export function createDispensingService(options = {}) {
  const prescriptions = new Map();
  const lots = new Map();
  const dispenses = new Map();
  const idempotencySeen = new Set();
  const returns = new Map();
  const refillReviews = [];
  const marEvents = [];
  const chargeEvents = [];

  let dspSeq = 3001, retSeq = 401, rflSeq = 601;
  const todayIso = () => options.todayIso ?? new Date().toISOString().slice(0, 10);

  function seedPrescription(d2Row) {
    const rx = d2Row.id ? normalizeD2Prescription(d2Row) : { ...d2Row, lifecycleStage: "signed_prescription" };
    prescriptions.set(rx.prescriptionId, rx);
    return rx;
  }

  function seedLot(lot) {
    lots.set(lot.lotId, { ...lot });
    return lots.get(lot.lotId);
  }

  function dispensedQtyForPrescription(prescriptionId) {
    let total = 0;
    for (const d of dispenses.values()) {
      if (d.prescriptionId === prescriptionId) total += d.dispensedQty;
    }
    return total;
  }

  function dispense({
    idempotencyKey,
    prescriptionId,
    lotId,
    itemId,
    quantity,
    isSubstitution = false,
    clinicianApprovedBy = null,
    counsellingCompleted = false,
    counsellingNotes = "",
    actorUserId,
    actorRole,
  }) {
    const denied = requirePharmacist(actorRole, "dispense medication"); if (denied) return denied;
    const key = String(idempotencyKey ?? "").trim();
    if (!key) return fail(400, "idempotencyKey is required to prevent double dispense.");
    if (idempotencySeen.has(key)) return fail(409, `Duplicate dispense blocked (idempotencyKey '${key}' already processed).`);

    const rx = prescriptions.get(prescriptionId);
    if (!rx) return fail(404, `Prescription '${prescriptionId}' not found.`);

    const lot = lots.get(lotId);
    if (!lot) return fail(404, `Lot '${lotId}' not found.`);

    if (isSubstitution && !clinicianApprovedBy) {
      return fail(409, "Substitution dispense requires both pharmacist and clinician approval.");
    }

    const alreadyDispensed = dispensedQtyForPrescription(prescriptionId);
    const remaining = rx.quantity - alreadyDispensed;
    if (remaining <= 0) return fail(409, `Prescription '${prescriptionId}' is already fully dispensed.`);
    if (quantity > remaining) {
      return fail(409, `Cannot dispense ${quantity}; only ${remaining} remaining on '${prescriptionId}'.`);
    }

    const lotCheck = isLotDispensable(lot, quantity, todayIso());
    if (!lotCheck.ok) return fail(409, lotCheck.reason);

    // Atomic stock decrement
    lot.quantityOnHand -= quantity;
    const newTotal = alreadyDispensed + quantity;
    const state = newTotal === rx.quantity ? "dispensed" : "partially_dispensed";
    const fillType = isSubstitution ? "substitution" : state === "dispensed" ? "full" : "partial";
    const dispenseId = `DSP-${dspSeq++}`;
    const now = new Date().toISOString();
    const chargeEventKey = buildD4ChargeEventKey("pharmacy_dispense_completed", prescriptionId, dispenseId);

    const record = {
      dispenseId,
      idempotencyKey: key,
      prescriptionId,
      patientId: rx.patientId,
      encounterId: rx.encounterId,
      itemId: itemId || lot.itemId,
      lotId: lot.lotId,
      batchCode: lot.batchCode,
      prescribedQty: rx.quantity,
      dispensedQty: quantity,
      remainingAfter: rx.quantity - newTotal,
      fillType,
      isSubstitution: Boolean(isSubstitution),
      pharmacistApprovedBy: actorUserId,
      clinicianApprovedBy: isSubstitution ? clinicianApprovedBy : null,
      counsellingCompleted: Boolean(counsellingCompleted),
      counsellingNotes: String(counsellingNotes).trim(),
      lifecycleStage: "dispense_fulfilment",
      state,
      chargeEventKey,
      dispensedAt: now,
    };

    dispenses.set(dispenseId, record);
    idempotencySeen.add(key);

    // Publish dispense event to inpatient MAR (D3)
    const marEvent = {
      eventType: D4_EVENT_TYPES.dispenseFulfilled,
      schemaVersion: D4_CONTRACT_VERSION,
      idempotencyKey: key,
      occurredAt: now,
      payload: {
        dispenseId,
        prescriptionId,
        patientId: rx.patientId,
        encounterId: rx.encounterId,
        batchCode: lot.batchCode,
        quantityDispensed: quantity,
        lifecycleStage: "dispense_fulfilment",
      },
    };
    marEvents.push(marEvent);

    // Publish billable debit event to Finance (D5)
    chargeEvents.push({
      chargeEventKey,
      trigger: "pharmacy_dispense_completed",
      sourceOrderId: prescriptionId,
      sourceFulfilmentId: dispenseId,
      direction: "debit",
      quantity,
      occurredAt: now,
    });

    return { ok: true, status: 201, dispense: { ...record }, lot: { ...lot }, marEvent };
  }

  function returnDispense({ dispenseId, quantity, reason, actorUserId, actorRole }) {
    const denied = requirePharmacist(actorRole, "process dispense return"); if (denied) return denied;
    const record = dispenses.get(dispenseId);
    if (!record) return fail(404, `Dispense '${dispenseId}' not found.`);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > record.dispensedQty) {
      return fail(400, "Return quantity must be positive and cannot exceed dispensed quantity.");
    }
    if (!String(reason ?? "").trim()) return fail(400, "Return reason is mandatory.");

    const lot = lots.get(record.lotId);
    lot.quantityOnHand += quantity;
    record.state = "returned";

    const returnId = `RET-${retSeq++}`;
    const creditEventKey = buildD4ChargeEventKey("pharmacy_dispense_returned", record.prescriptionId, returnId);
    const ret = {
      returnId,
      dispenseId,
      lotId: record.lotId,
      returnedQty: quantity,
      reason: String(reason).trim(),
      creditEventKey,
      returnedByUserId: actorUserId,
      returnedAt: new Date().toISOString(),
    };
    returns.set(returnId, ret);
    chargeEvents.push({
      chargeEventKey: creditEventKey,
      trigger: "pharmacy_dispense_returned",
      sourceOrderId: record.prescriptionId,
      sourceFulfilmentId: returnId,
      direction: "credit",
      quantity,
      occurredAt: ret.returnedAt,
    });

    return { ok: true, status: 201, returnRecord: { ...ret }, lot: { ...lot } };
  }

  function reviewRefill({ prescriptionId, eligible, decision, reviewNotes, actorUserId, actorRole }) {
    const denied = requirePharmacist(actorRole, "review prescription refill"); if (denied) return denied;
    const rx = prescriptions.get(prescriptionId);
    if (!rx) return fail(404, `Prescription '${prescriptionId}' not found.`);
    if (!["approved", "rejected", "pending"].includes(decision)) return fail(400, "Invalid refill decision.");
    if (decision === "approved" && !eligible) return fail(409, "Ineligible refill cannot be approved.");
    const review = {
      reviewId: `RFL-${rflSeq++}`,
      prescriptionId,
      patientId: rx.patientId,
      eligible: Boolean(eligible),
      decision,
      reviewNotes: String(reviewNotes || "").trim(),
      reviewedByUserId: actorUserId,
      reviewedAt: new Date().toISOString(),
    };
    refillReviews.push(review);
    return { ok: true, status: 201, review };
  }

  function getReconciliationTrace(prescriptionId) {
    const rx = prescriptions.get(prescriptionId);
    if (!rx) return null;
    const rxDispenses = Array.from(dispenses.values()).filter((d) => d.prescriptionId === prescriptionId);
    return {
      prescribed: { prescriptionId: rx.prescriptionId, quantity: rx.quantity, stage: "signed_prescription" },
      dispensed: rxDispenses.map((d) => ({ dispenseId: d.dispenseId, quantity: d.dispensedQty, batchCode: d.batchCode, stage: "dispense_fulfilment" })),
      marEventsPublished: marEvents.filter((e) => e.payload.prescriptionId === prescriptionId).length,
      administeredStage: "owned_by_d3_mar",
    };
  }

  return {
    seedPrescription,
    seedLot,
    dispense,
    returnDispense,
    reviewRefill,
    getReconciliationTrace,
    getMarEvents: () => marEvents.map((e) => ({ ...e })),
    getChargeEvents: () => chargeEvents.map((e) => ({ ...e })),
    getLot: (id) => (lots.has(id) ? { ...lots.get(id) } : null),
  };
}

export function createDispensingRouter(service = createDispensingService()) {
  const router = express.Router();
  const send = (res, out) => res.status(out.status).json(out);
  router.post("/dispense", (req, res) => send(res, service.dispense({ ...req.body, actorUserId: req.header("x-user-id") || "USR-106", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/dispense/:id/return", (req, res) => send(res, service.returnDispense({ dispenseId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-106", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/refills/review", (req, res) => send(res, service.reviewRefill({ ...req.body, actorUserId: req.header("x-user-id") || "USR-106", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.get("/prescriptions/:id/reconciliation", (req, res) => {
    const trace = service.getReconciliationTrace(req.params.id);
    if (!trace) return res.status(404).json({ ok: false, error: "Prescription not found." });
    res.json({ ok: true, trace });
  });
  return router;
}
