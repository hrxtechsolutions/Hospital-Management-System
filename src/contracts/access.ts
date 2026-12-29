/**
 * Shared RBAC & Access Contracts — single source of truth for Roles, Locations,
 * Resources, Actions, and the Permission Matrix across frontend and backend API.
 */

export const ROLES = [
  "Admin",
  "Reception",
  "Doctor",
  "Nurse",
  "Lab",
  "Pharmacy",
  "Cashier",
  "Patient",
] as const;

export type Role = (typeof ROLES)[number];

export const ACTIONS = ["read", "create", "update", "delete", "approve", "export"] as const;
export type AccessAction = (typeof ACTIONS)[number];

export const RESOURCES = [
  "departments",
  "users",
  "patients",
  "doctors",
  "appointments",
  "consultations",
  "nursing",
  "lab",
  "pharmacy",
  "admissions",
  "billing",
  "approvals",
  "files",
  "reports",
  "activity",
  "qr_booking",
] as const;

export type Resource = (typeof RESOURCES)[number];

export const LOCATIONS_BY_ROLE: Record<Role, readonly string[]> = {
  Admin: [
    "OPD-1",
    "OPD-2",
    "Emergency",
    "General Ward",
    "Pediatric Ward",
    "Registration Desk",
  ],
  Reception: ["Registration Desk", "OPD-1", "OPD-2"],
  Doctor: ["OPD-1", "OPD-2", "Emergency", "General Ward", "Pediatric Ward"],
  Nurse: ["General Ward", "Pediatric Ward", "Emergency", "OPD-1"],
  Lab: ["Central Laboratory", "Diagnostic Sample Desk"],
  Pharmacy: ["OPD Pharmacy", "IPD Pharmacy", "Emergency Pharmacy"],
  Cashier: ["Billing Desk", "Registration Desk"],
  Patient: ["Patient Portal"],
};

const ALL: readonly AccessAction[] = ["read", "create", "update", "delete", "approve", "export"];

export const PERMISSION_MATRIX: Record<Role, Partial<Record<Resource, readonly AccessAction[]>>> = {
  Admin: {
    departments: ALL,
    users: ALL,
    patients: ALL,
    doctors: ALL,
    appointments: ALL,
    consultations: ALL,
    nursing: ALL,
    lab: ALL,
    pharmacy: ALL,
    admissions: ALL,
    billing: ALL,
    approvals: ALL,
    files: ALL,
    reports: ["read", "export"],
    activity: ["read", "export"],
    // QR Booking is intentionally omitted for Admin self-service view
  },
  Reception: {
    departments: ["read"],
    patients: ["read", "create", "update"],
    doctors: ["read"],
    appointments: ["read", "create", "update", "export"],
    admissions: ["read", "create"],
    approvals: ["read", "create"],
    files: ["read", "create"],
    qr_booking: ["read", "create"],
  },
  Doctor: {
    departments: ["read"],
    patients: ["read", "update"],
    doctors: ["read"],
    appointments: ["read", "update"],
    consultations: ["read", "create", "update"],
    nursing: ["read"],
    lab: ["read", "create"],
    pharmacy: ["read"],
    admissions: ["read", "create", "update"],
    approvals: ["read", "create", "approve"],
    files: ["read", "create"],
    qr_booking: ["read", "create"],
  },
  Nurse: {
    departments: ["read"],
    patients: ["read"],
    doctors: ["read"],
    appointments: ["read"],
    consultations: ["read"],
    nursing: ["read", "create", "update"],
    admissions: ["read", "update"],
    approvals: ["read", "create"],
    files: ["read", "create"],
  },
  Lab: {
    departments: ["read"],
    patients: ["read"],
    lab: ["read", "create", "update", "approve", "export"],
    approvals: ["read", "create", "approve"],
    files: ["read", "create"],
  },
  Pharmacy: {
    departments: ["read"],
    patients: ["read"],
    pharmacy: ["read", "create", "update", "export"],
    approvals: ["read", "create", "approve"],
    files: ["read", "create"],
  },
  Cashier: {
    departments: ["read"],
    patients: ["read"],
    billing: ["read", "create", "update", "export"],
    reports: ["read", "export"],
    approvals: ["read", "create", "approve"],
    files: ["read", "create"],
  },
  Patient: {
    appointments: ["read", "create"],
    lab: ["read"],
    billing: ["read"],
    qr_booking: ["read", "create"],
  },
};

export function canAccess(role: Role, resource: Resource, action: AccessAction): boolean {
  const allowed = PERMISSION_MATRIX[role]?.[resource];
  return Array.isArray(allowed) && allowed.includes(action);
}

export function canAccessLocation(role: Role, location: string): boolean {
  const allowed = LOCATIONS_BY_ROLE[role];
  return Array.isArray(allowed) && allowed.includes(location);
}

export function listResourcesForRole(role: Role): Resource[] {
  return Object.keys(PERMISSION_MATRIX[role] ?? {}) as Resource[];
}
