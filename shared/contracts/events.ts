/**
 * Frozen Domain Event Envelope Contract.
 * Used for SSE real-time broadcasts and future outbox/message-broker delivery.
 */

export const EVENT_ENVELOPE_VERSION = "1.0" as const;

export const DOMAIN_IDS = ["D1", "D2", "D3", "D4", "D5"] as const;
export type DomainId = (typeof DOMAIN_IDS)[number];

export const EVENT_TYPES = [
  // D1 — Platform / Auth / RBAC / Audit
  "platform.activity.logged",
  "platform.user.created",
  "platform.user.updated",
  "platform.role.assigned",

  // D2 — Patients / Appointments / Queue / QR Booking / Admissions
  "patient.registered",
  "patient.updated",
  "appointment.created",
  "appointment.updated",
  "appointment.cancelled",
  "qr_booking.confirmed",
  "admission.created",
  "admission.transferred",
  "admission.discharged",

  // D3 — Clinical / Consultations / Nursing / Wards / OT
  "consultation.completed",
  "consultation.amended",
  "vitals.recorded",
  "surgery.scheduled",

  // D4 — Diagnostics / Pharmacy
  "lab.order.created",
  "lab.result.released",
  "radiology.report.released",
  "blood_bank.stock.updated",
  "pharmacy.prescription.dispensed",
  "pharmacy.stock.adjusted",

  // D5 — Billing / Departments / Operations / Files / Approvals
  "billing.invoice.created",
  "billing.payment.recorded",
  "billing.refund.issued",
  "department.status.updated",
  "approval.requested",
  "approval.decided",
  "file.uploaded",
  "file.deleted",
  "file.expired.purged",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export interface EventActor {
  userId?: string;
  role: string;
  location?: string;
}

export interface EventEnvelope<TPayload = Record<string, unknown>> {
  eventId: string;
  eventType: EventType | string;
  version: typeof EVENT_ENVELOPE_VERSION;
  occurredAt: string;
  source: DomainId | "system";
  entityId?: string;
  requestId?: string;
  actor?: EventActor;
  payload: TPayload;
}

export function isValidEventEnvelope(value: unknown): value is EventEnvelope {
  if (!value || typeof value !== "object") return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.eventId === "string" &&
    e.eventId.length > 0 &&
    typeof e.eventType === "string" &&
    e.eventType.length > 0 &&
    e.version === EVENT_ENVELOPE_VERSION &&
    typeof e.occurredAt === "string" &&
    !Number.isNaN(Date.parse(e.occurredAt)) &&
    typeof e.source === "string" &&
    (DOMAIN_IDS.includes(e.source as DomainId) || e.source === "system") &&
    e.payload !== null &&
    typeof e.payload === "object"
  );
}
