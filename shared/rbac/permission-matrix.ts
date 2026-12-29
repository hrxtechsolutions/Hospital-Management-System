import type { Role } from "./roles.ts";
import type { Permission } from "./scopes.ts";

const p = (
  resource: Permission["resource"],
  action: Permission["action"],
  scope: Permission["scope"],
): Permission => ({ resource, action, scope });

/**
 * Least-privilege scoped permission matrix separating administrative
 * governance from clinical sign-off and patient data ownership.
 */
export const PERMISSION_MATRIX: Partial<Record<Role, readonly Permission[]>> = {
  SuperAdmin: [
    p("hospitals", "read", "platform"),
    p("hospitals", "configure", "platform"),
    p("branches", "read", "platform"),
    p("branches", "create", "platform"),
    p("departments", "read", "platform"),
    p("departments", "configure", "platform"),
    p("roles", "manage_permissions", "platform"),
    p("users", "read", "platform"),
    p("users", "create", "platform"),
    p("users", "update", "platform"),
    p("audit_logs", "read", "platform"),
    p("audit_logs", "export", "platform"),
  ],

  // Admin manages operations, staffing, and config — NOT signing/deleting clinical records!
  Admin: [
    p("departments", "read", "hospital"),
    p("departments", "configure", "hospital"),
    p("locations", "read", "hospital"),
    p("locations", "configure", "hospital"),
    p("users", "read", "hospital"),
    p("users", "create", "hospital"),
    p("users", "update", "hospital"),
    p("staff_assignments", "assign", "hospital"),
    p("staff_assignments", "read", "hospital"),
    p("patients", "read", "hospital"),
    p("doctors", "read", "hospital"),
    p("doctors", "update", "hospital"),
    p("appointments", "read", "hospital"),
    p("appointments", "export", "hospital"),
    p("admissions", "read", "hospital"),
    p("beds", "read", "hospital"),
    p("billing", "read", "hospital"),
    p("billing", "export", "hospital"),
    p("approvals", "read", "hospital"),
    p("approvals", "approve", "hospital"),
    p("approvals", "reject", "hospital"),
    p("files", "read", "hospital"),
    p("files", "delete", "hospital"),
    p("reports", "read", "hospital"),
    p("reports", "export", "hospital"),
    p("activity", "read", "hospital"),
    p("activity", "export", "hospital"),
    p("audit_logs", "read", "hospital"),
    p("settings", "configure", "hospital"),
    // Intentionally NO delete/sign/amend on consultations, prescriptions, or lab_results!
    // Intentionally NO qr_booking self-service access!
  ],

  Reception: [
    p("departments", "read", "branch"),
    p("patients", "read", "branch"),
    p("patients", "create", "branch"),
    p("patients", "update", "branch"),
    p("doctors", "read", "branch"),
    p("appointments", "read", "branch"),
    p("appointments", "create", "branch"),
    p("appointments", "update", "branch"),
    p("appointments", "cancel", "branch"),
    p("queue_management", "read", "location"),
    p("queue_management", "create", "location"),
    p("admissions", "read", "branch"),
    p("admissions", "create", "branch"),
    p("approvals", "read", "branch"),
    p("approvals", "create", "branch"),
    p("files", "read", "branch"),
    p("files", "create", "branch"),
    p("qr_booking", "read", "branch"),
    p("qr_booking", "create", "branch"),
  ],

  Doctor: [
    p("departments", "read", "branch"),
    p("patients", "read", "assigned"),
    p("doctors", "read", "branch"),
    p("appointments", "read", "assigned"),
    p("appointments", "update", "assigned"),
    p("consultations", "read", "assigned"),
    p("consultations", "create", "assigned"),
    p("consultations", "sign", "assigned"),
    p("consultations", "amend", "assigned"),
    p("diagnoses", "create", "assigned"),
    p("prescriptions", "create", "assigned"),
    p("prescriptions", "prescribe", "assigned"),
    p("prescriptions", "sign", "assigned"),
    p("lab_orders", "order", "assigned"),
    p("lab_results", "read", "assigned"),
    p("radiology_orders", "order", "assigned"),
    p("nursing", "read", "assigned"),
    p("admissions", "admit", "branch"),
    p("discharges", "discharge", "assigned"),
    p("approvals", "read", "branch"),
    p("approvals", "approve", "department"),
    p("approvals", "reject", "department"),
    p("files", "read", "assigned"),
    p("files", "create", "assigned"),
    p("qr_booking", "read", "branch"),
  ],

  Surgeon: [
    p("patients", "read", "assigned"),
    p("operation_theatre", "read", "location"),
    p("surgeries", "create", "assigned"),
    p("surgeries", "sign", "assigned"),
    p("consultations", "read", "assigned"),
    p("approvals", "approve", "department"),
    p("approvals", "reject", "department"),
  ],

  Anesthesiologist: [
    p("patients", "read", "assigned"),
    p("anesthesia", "create", "assigned"),
    p("anesthesia", "sign", "assigned"),
    p("operation_theatre", "read", "location"),
    p("icu", "read", "location"),
  ],

  Nurse: [
    p("departments", "read", "branch"),
    p("patients", "read", "location"),
    p("vital_signs", "read", "location"),
    p("vital_signs", "create", "location"),
    p("nursing", "read", "location"),
    p("nursing", "create", "location"),
    p("medication_administration", "administer", "location"),
    p("care_plans", "read", "location"),
    p("admissions", "read", "location"),
    p("beds", "transfer", "location"),
    p("approvals", "read", "location"),
    p("approvals", "create", "location"),
    p("files", "read", "location"),
    p("files", "create", "location"),
  ],

  Lab: [
    p("departments", "read", "branch"),
    p("lab", "read", "department"),
    p("lab_orders", "read", "department"),
    p("lab_samples", "collect", "department"),
    p("lab_results", "create", "department"),
    p("lab_results", "validate", "department"),
    p("lab_results", "release", "department"),
    p("approvals", "read", "department"),
    p("approvals", "approve", "department"),
    p("files", "read", "department"),
    p("files", "create", "department"),
  ],

  Pathologist: [
    p("lab_results", "read", "department"),
    p("lab_results", "validate", "department"),
    p("lab_results", "sign", "department"),
    p("lab_results", "release", "department"),
  ],

  LabTechnician: [
    p("lab_orders", "read", "department"),
    p("lab_samples", "collect", "department"),
    p("lab_results", "create", "department"),
  ],

  Radiologist: [
    p("radiology_orders", "read", "department"),
    p("radiology_images", "read", "department"),
    p("radiology_reports", "create", "department"),
    p("radiology_reports", "sign", "department"),
    p("radiology_reports", "release", "department"),
  ],

  Pharmacy: [
    p("departments", "read", "branch"),
    p("pharmacy", "read", "department"),
    p("prescriptions", "read", "department"),
    p("medicine_batches", "read", "department"),
    p("medicine_batches", "create", "department"),
    p("medicine_stock", "update", "department"),
    p("medicine_dispensing", "dispense", "department"),
    p("approvals", "read", "department"),
    p("approvals", "approve", "department"),
    p("files", "read", "department"),
    p("files", "create", "department"),
  ],

  Cashier: [
    p("departments", "read", "branch"),
    p("billing", "read", "branch"),
    p("invoices", "create", "branch"),
    p("payments", "collect_payment", "branch"),
    p("refunds", "refund", "branch"),
    p("reports", "read", "branch"),
    p("reports", "export", "branch"),
    p("approvals", "read", "branch"),
    p("files", "read", "branch"),
    p("files", "create", "branch"),
  ],

  Accountant: [
    p("accounts", "read", "hospital"),
    p("expenses", "read", "hospital"),
    p("financial_reports", "read", "hospital"),
    p("financial_reports", "export", "hospital"),
    p("payments", "reconcile", "hospital"),
  ],

  InsuranceOfficer: [
    p("insurance", "read", "branch"),
    p("insurance_claims", "create", "branch"),
    p("insurance_claims", "submit", "branch"),
    p("insurance_claims", "update", "branch"),
  ],

  HR: [
    p("employees", "read", "hospital"),
    p("employees", "create", "hospital"),
    p("employees", "update", "hospital"),
    p("attendance", "read", "hospital"),
    p("shifts", "assign", "hospital"),
    p("duty_rosters", "create", "hospital"),
    p("leave", "approve", "hospital"),
    p("payroll", "read", "hospital"),
  ],

  InventoryManager: [
    p("inventory", "read", "branch"),
    p("stock_transfers", "create", "branch"),
    p("stock_adjustments", "update", "branch"),
    p("vendors", "read", "branch"),
  ],

  ProcurementOfficer: [
    p("purchase_requests", "read", "branch"),
    p("purchase_orders", "create", "branch"),
    p("vendors", "create", "branch"),
    p("goods_receipts", "verify", "branch"),
  ],

  QualityOfficer: [
    p("quality_management", "read", "hospital"),
    p("incident_reports", "read", "hospital"),
    p("compliance", "read", "hospital"),
    p("audit_logs", "read", "hospital"),
  ],

  Auditor: [
    p("audit_logs", "read", "hospital"),
    p("audit_logs", "export", "hospital"),
    p("financial_reports", "read", "hospital"),
    p("reports", "read", "hospital"),
  ],

  Patient: [
    p("appointments", "read", "own"),
    p("appointments", "create", "own"),
    p("lab", "read", "own"),
    p("lab_results", "read", "own"),
    p("billing", "read", "own"),
    p("patient_documents", "read", "own"),
    p("qr_booking", "read", "own"),
    p("qr_booking", "create", "own"),
  ],
};
