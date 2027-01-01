/**
 * Canonical Contracts — Diagnostics, Medicine, and Supply Chain
 * Day 01 (Wednesday, 30 December 2026) — NIRAMIO HMS
 *
 * Single source of truth for diagnostics/pharmacy domain entities, state transitions,
 * ownership boundaries, event envelopes, and charge interfaces.
 */

export const D4_CONTRACT_VERSION = "1.0.0" as const;

export const D4_ID_PREFIXES = {
  diagnosticOrder: "LAB",
  prescriptionRef: "RX",
  specimenAccession: "ACC",
  diagnosticResult: "RES",
  radiologyStudy: "STD",
  bloodUnit: "BG",
  dispenseFulfilment: "DSP",
  inventoryItem: "ITM",
  inventoryLot: "LOT",
  purchaseOrder: "PO",
  goodsReceipt: "GRN",
  stockLedgerEntry: "LED",
  resultAcknowledgement: "ACK",
  criticalEscalation: "ESC",
  chargeEvent: "CHG",
} as const;

export type D4EntityKey = keyof typeof D4_ID_PREFIXES;
export type D4EntityPrefix = (typeof D4_ID_PREFIXES)[D4EntityKey];

export function d4IdPattern(entity: D4EntityKey): RegExp {
  const prefix = D4_ID_PREFIXES[entity];
  return new RegExp(`^${prefix}-(?:[A-Z0-9]+-)?\\d{3,}$`);
}

export function isValidD4Id(value: string, entity: D4EntityKey): boolean {
  if (typeof value !== "string") return false;
  return d4IdPattern(entity).test(value.trim());
}

export const D4_OWNERSHIP_BOUNDARIES = {
  domain: "D4",
  name: "Diagnostics, Medicine and Supply Chain",
  departmentEntryCount: 40,
  portals: [
    "Lab",
    "Radiology",
    "Blood Bank",
    "Pharmacist",
    "Storekeeper",
    "Procurement",
    "CSSD",
  ],
  peerReviewer: "D5",
  owns: [
    "specimen_accession",
    "diagnostic_processing",
    "verified_result_and_release",
    "radiology_study_and_reporting",
    "blood_bank_unit_and_compatibility_trace",
    "dispense_fulfilment",
    "item_lot_catalog",
    "goods_received_note",
    "stock_ledger",
    "cssd_sterilization_trace",
  ],
  consumesFromD2: [
    "enterprise_patient_id",
    "encounter_id",
    "signed_diagnostic_order_id",
    "signed_prescription_id",
  ],
  coordinatesWithD3: [
    "result_acknowledgement_and_clinical_action",
    "critical_result_escalation_to_care_team",
    "dispense_event_for_inpatient_mar",
    "blood_unit_issue_and_transfusion_trace",
  ],
  publishesToD5: [
    "billable_diagnostic_charge_event",
    "billable_pharmacy_dispense_charge_event",
    "dispense_return_credit_event",
    "grn_vendor_invoice_reference",
  ],
  explicitlyExcluded: [
    "patient_registration_and_mrn_master (D2)",
    "clinical_order_entry_and_signing (D2)",
    "inpatient_mar_administration (D3)",
    "invoice_payment_refund_and_claims (D5)",
  ],
} as const;

export type D4ServiceKind =
  | "laboratory"
  | "radiology"
  | "pathology"
  | "microbiology"
  | "molecular"
  | "blood_bank"
  | "cardiology_ecg_eeg_endoscopy";

export type OrderPriority = "routine" | "urgent" | "stat";

export interface DiagnosticOrderContract {
  orderId: string;
  patientId: string;
  encounterId: string;
  branchId: string;
  departmentCode: string;
  serviceKind: D4ServiceKind;
  serviceCode: string;
  serviceName: string;
  priority: OrderPriority;
  orderedByClinicianId: string;
  signedAt: string;
  clinicalIndication?: string;
  status: "signed" | "accepted" | "in_progress" | "completed" | "cancelled";
}

export interface MedicationOrderRefContract {
  prescriptionId: string;
  patientId: string;
  encounterId: string;
  branchId: string;
  prescribedByClinicianId: string;
  signedAt: string;
  itemCode: string;
  prescribedQuantity: number;
  unitOfMeasure: string;
  route: string;
  frequency: string;
  durationDays?: number;
  lifecycleStage: "signed_prescription";
}

export const SPECIMEN_STATES = [
  "ordered",
  "collected",
  "rejected",
  "recollected",
  "received",
  "processing",
  "completed",
] as const;

export type SpecimenState = (typeof SPECIMEN_STATES)[number];

export const SPECIMEN_TRANSITIONS: Record<SpecimenState, readonly SpecimenState[]> = {
  ordered: ["collected"],
  collected: ["received", "rejected"],
  rejected: ["recollected"],
  recollected: ["received", "rejected"],
  received: ["processing", "rejected"],
  processing: ["completed", "rejected"],
  completed: [],
};

export interface SpecimenAccessionContract {
  accessionId: string;
  orderId: string;
  barcode: string;
  specimenType: string;
  collectionCenterId: string;
  collectedByUserId?: string;
  collectedAt?: string;
  receivedByUserId?: string;
  receivedAt?: string;
  rejectionReason?: string;
  previousAccessionId?: string;
  state: SpecimenState;
}

export function canTransitionSpecimen(from: SpecimenState, to: SpecimenState): boolean {
  return SPECIMEN_TRANSITIONS[from].includes(to);
}

export const RESULT_STATES = [
  "draft",
  "entered",
  "verified",
  "released",
  "acknowledged",
  "amended",
] as const;

export type ResultState = (typeof RESULT_STATES)[number];

export const RESULT_TRANSITIONS: Record<ResultState, readonly ResultState[]> = {
  draft: ["entered"],
  entered: ["verified"],
  verified: ["released", "amended"],
  released: ["acknowledged", "amended"],
  acknowledged: ["amended"],
  amended: ["verified"],
};

export type ResultFlag = "normal" | "low" | "high" | "abnormal" | "critical";

export interface DiagnosticResultContract {
  resultId: string;
  orderId: string;
  accessionId?: string;
  studyId?: string;
  patientId: string;
  encounterId: string;
  serviceKind: D4ServiceKind;
  version: number;
  supersedesResultId?: string;
  resultValue: string;
  units?: string;
  referenceRange?: string;
  flag: ResultFlag;
  state: ResultState;
  enteredByUserId?: string;
  enteredAt?: string;
  verifiedByUserId?: string;
  verifiedAt?: string;
  releasedByUserId?: string;
  releasedAt?: string;
  visibleToPatient: boolean;
}

export function canTransitionResult(from: ResultState, to: ResultState): boolean {
  return RESULT_TRANSITIONS[from].includes(to);
}

export function canReleaseResultToPatient(
  result: Pick<DiagnosticResultContract, "state" | "verifiedByUserId" | "verifiedAt">,
): boolean {
  const allowedState = result.state === "verified" || result.state === "released" || result.state === "acknowledged";
  return allowedState && Boolean(result.verifiedByUserId) && Boolean(result.verifiedAt);
}

export interface ResultAcknowledgementContract {
  acknowledgementId: string;
  resultId: string;
  orderId: string;
  patientId: string;
  encounterId: string;
  acknowledgedByClinicianId: string;
  acknowledgedAt: string;
  clinicalActionNote: string;
  escalationId?: string;
}

export interface CriticalResultEscalationContract {
  escalationId: string;
  resultId: string;
  orderId: string;
  patientId: string;
  encounterId: string;
  flag: "critical" | "abnormal";
  notifiedTargetRole: string;
  notifiedUserId?: string;
  escalatedAt: string;
  slaDueAt: string;
  status: "open" | "acknowledged" | "escalated_further" | "closed";
  acknowledgementId?: string;
}

export interface RadiologyStudyContract {
  studyId: string;
  orderId: string;
  accessionId: string;
  patientId: string;
  encounterId: string;
  modality: "X-ray" | "CT" | "MRI" | "Ultrasound" | "Nuclear Medicine";
  bodyRegion: string;
  safetyScreeningApproved: boolean;
  status: "scheduled" | "in_progress" | "acquired" | "reported" | "verified" | "released";
  reportResultId?: string;
}

export interface BloodUnitContract {
  unitId: string;
  unitCode: string;
  bloodGroup: "A+" | "A-" | "B+" | "B-" | "O+" | "O-" | "AB+" | "AB-";
  component: "Red cells" | "Plasma" | "Platelets" | "Whole blood";
  expiryDate: string;
  screeningStatus: "pending" | "cleared" | "rejected";
  status: "quarantined" | "available" | "reserved" | "issued" | "returned" | "discarded";
  reservedForPatientId?: string;
  compatibilityVerifiedBy?: string;
}

export const DISPENSE_STATES = [
  "queued",
  "verified_by_pharmacist",
  "partially_dispensed",
  "dispensed",
  "returned",
  "cancelled",
] as const;

export type DispenseState = (typeof DISPENSE_STATES)[number];

export interface DispenseFulfilmentContract {
  dispenseId: string;
  prescriptionId: string;
  patientId: string;
  encounterId: string;
  branchId: string;
  storeLocationId: string;
  itemId: string;
  lotId: string;
  quantityDispensed: number;
  isSubstitution: boolean;
  substitutionApprovedBy?: string;
  dispensedByPharmacistId?: string;
  dispensedAt?: string;
  counsellingCompleted: boolean;
  lifecycleStage: "dispense_fulfilment";
  state: DispenseState;
  stockLedgerEntryId?: string;
  chargeEventKey?: string;
}

export function canTransitionDispense(from: DispenseState, to: DispenseState): boolean {
  const transitions: Record<DispenseState, readonly DispenseState[]> = {
    queued: ["verified_by_pharmacist", "cancelled"],
    verified_by_pharmacist: ["partially_dispensed", "dispensed", "cancelled"],
    partially_dispensed: ["dispensed", "returned"],
    dispensed: ["returned"],
    returned: [],
    cancelled: [],
  };
  return transitions[from].includes(to);
}

export interface InventoryItemContract {
  itemId: string;
  sku: string;
  genericName: string;
  brandName?: string;
  category: "medicine" | "consumable" | "reagent" | "blood_product" | "equipment";
  unitOfMeasure: string;
  reorderLevel: number;
  requiresPrescription: boolean;
  status: "active" | "inactive";
}

export interface InventoryLotContract {
  lotId: string;
  itemId: string;
  batchCode: string;
  expiryDate: string;
  storeLocationId: string;
  branchId: string;
  quantityOnHand: number;
  unitCostMinor: number;
  currency: "INR";
  status: "active" | "quarantined" | "recalled" | "expired" | "depleted";
}

export function isLotDispensable(
  lot: Pick<InventoryLotContract, "status" | "expiryDate" | "quantityOnHand">,
  requiredQty: number,
  todayIso: string,
): { ok: boolean; reason?: string } {
  if (lot.status === "recalled") return { ok: false, reason: "Lot is recalled and blocked from dispense." };
  if (lot.status === "quarantined") return { ok: false, reason: "Lot is quarantined and blocked from dispense." };
  if (lot.status === "expired" || lot.expiryDate < todayIso) {
    return { ok: false, reason: "Lot is expired and cannot be dispensed." };
  }
  if (!Number.isInteger(requiredQty) || requiredQty <= 0) {
    return { ok: false, reason: "Requested quantity must be a positive integer." };
  }
  if (lot.quantityOnHand < requiredQty) {
    return { ok: false, reason: "Insufficient stock on hand for this lot." };
  }
  return { ok: true };
}

export interface GoodsReceivedNoteContract {
  grnId: string;
  purchaseOrderId: string;
  supplierId: string;
  branchId: string;
  receivingStoreId: string;
  receivedByUserId: string;
  receivedAt: string;
  vendorInvoiceRef?: string;
  status: "draft" | "verified" | "posted";
  lines: Array<{
    itemId: string;
    batchCode: string;
    expiryDate: string;
    orderedQty: number;
    receivedQty: number;
    unitCostMinor: number;
    lotId?: string;
    stockLedgerEntryId?: string;
  }>;
}

export type StockMovementType =
  | "grn_receipt"
  | "dispense_issue"
  | "dispense_return"
  | "transfer_in"
  | "transfer_out"
  | "adjustment"
  | "expiry_writeoff"
  | "supplier_return";

export interface StockLedgerEntryContract {
  ledgerEntryId: string;
  idempotencyKey: string;
  branchId: string;
  storeLocationId: string;
  itemId: string;
  lotId: string;
  movementType: StockMovementType;
  quantityDelta: number;
  balanceAfter: number;
  sourceEntityType: "grn" | "dispense" | "transfer" | "cycle_count" | "supplier_return";
  sourceEntityId: string;
  performedByUserId: string;
  occurredAt: string;
}

export function validateStockLedgerEntry(entry: StockLedgerEntryContract): { ok: boolean; error?: string } {
  if (!entry.idempotencyKey || !entry.idempotencyKey.trim()) {
    return { ok: false, error: "Stock ledger entry requires an idempotency key." };
  }
  if (!Number.isInteger(entry.quantityDelta) || entry.quantityDelta === 0) {
    return { ok: false, error: "quantityDelta must be a non-zero integer." };
  }
  if (!Number.isInteger(entry.balanceAfter) || entry.balanceAfter < 0) {
    return { ok: false, error: "balanceAfter cannot be negative." };
  }
  return { ok: true };
}

export const D4_EVENT_TYPES = {
  resultVerified: "d4.result.verified",
  resultReleased: "d4.result.released",
  resultAcknowledged: "d4.result.acknowledged",
  criticalResultEscalated: "d4.result.critical_escalated",
  dispenseFulfilled: "d4.pharmacy.dispensed",
  dispenseReturned: "d4.pharmacy.returned",
  grnPosted: "d4.procurement.grn_posted",
  chargeReady: "d4.charge.ready",
} as const;

export type D4EventType = (typeof D4_EVENT_TYPES)[keyof typeof D4_EVENT_TYPES];

export interface D4EventEnvelope<TPayload> {
  eventId: string;
  eventType: D4EventType;
  schemaVersion: typeof D4_CONTRACT_VERSION;
  correlationId: string;
  idempotencyKey: string;
  branchId: string;
  occurredAt: string;
  actorUserId: string;
  payload: TPayload;
}

export const D4_CHARGE_TRIGGERS = [
  "diagnostic_result_released",
  "radiology_report_released",
  "blood_unit_issued",
  "pharmacy_dispense_completed",
  "pharmacy_dispense_returned",
] as const;

export type D4ChargeTrigger = (typeof D4_CHARGE_TRIGGERS)[number];

export interface D4ChargeEventContract {
  chargeEventKey: string;
  trigger: D4ChargeTrigger;
  sourceOrderId: string;
  sourceFulfilmentId: string;
  patientId: string;
  encounterId: string;
  branchId: string;
  serviceOrItemCode: string;
  quantity: number;
  direction: "debit" | "credit";
  occurredAt: string;
}

export function buildD4ChargeEventKey(
  trigger: D4ChargeTrigger,
  sourceOrderId: string,
  sourceFulfilmentId: string,
): string {
  return `D4:${trigger}:${sourceOrderId.trim().toUpperCase()}:${sourceFulfilmentId.trim().toUpperCase()}`;
}
