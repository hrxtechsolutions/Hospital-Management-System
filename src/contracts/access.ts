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
    "Administration Office",
    "Registration Desk",
    "Appointment Desk",
    "Admission Desk",
    "Discharge Desk",
    "OPD-1",
    "OPD-2",
    "Emergency",
    "General Ward",
    "Pediatric Ward",
    "Maternity Ward",
    "Private Ward",
    "ICU",
    "NICU",
    "PICU",
    "Operation Theatre",
    "Nursing Station",
    "Central Laboratory",
    "Diagnostic Center",
    "Diagnostic Sample Desk",
    "OPD Pharmacy",
    "IPD Pharmacy",
    "Emergency Pharmacy",
    "Billing Desk",
    "Insurance Desk",
    "Central Store",
    "Blood Bank",
    "Medical Records Room",
    "Hospital Canteen",
  ],

  Reception: [
    "Registration Desk",
    "Appointment Desk",
    "Enquiry Desk",
    "Admission Desk",
    "Discharge Desk",
    "OPD-1",
    "OPD-2",
    "Emergency Registration Desk",
    "Diagnostic Reception",
  ],

  Doctor: [
    "OPD-1",
    "OPD-2",
    "Emergency",
    "General Ward",
    "Pediatric Ward",
    "Maternity Ward",
    "Private Ward",
    "ICU",
    "NICU",
    "PICU",
    "HDU",
    "Operation Theatre",
    "Recovery Room",
    "Labor Room",
    "Dialysis Unit",
    "Consultation Room",
    "Isolation Ward",
  ],

  Nurse: [
    "OPD-1",
    "OPD-2",
    "Emergency",
    "General Ward",
    "Pediatric Ward",
    "Maternity Ward",
    "Private Ward",
    "ICU",
    "NICU",
    "PICU",
    "HDU",
    "Nursing Station",
    "Operation Theatre",
    "Recovery Room",
    "Labor Room",
    "Injection Room",
    "Dressing Room",
    "Dialysis Unit",
    "Isolation Ward",
    "Observation Room",
    "Vaccination Room",
  ],

  Lab: [
    "Central Laboratory",
    "Diagnostic Sample Desk",
    "Sample Collection Center",
    "Pathology Laboratory",
    "Biochemistry Laboratory",
    "Microbiology Laboratory",
    "Hematology Laboratory",
    "Histopathology Laboratory",
    "Emergency Laboratory",
    "Molecular Diagnostics Laboratory",
  ],

  Pharmacy: [
    "OPD Pharmacy",
    "IPD Pharmacy",
    "Emergency Pharmacy",
    "Central Medicine Store",
    "Pharmacy Dispensing Counter",
    "Medicine Return Counter",
  ],

  Cashier: [
    "Billing Desk",
    "Registration Desk",
    "OPD Billing Counter",
    "IPD Billing Counter",
    "Emergency Billing Counter",
    "Pharmacy Billing Counter",
    "Diagnostic Billing Counter",
    "Discharge Billing Counter",
  ],

  Patient: [
    "Patient Portal",
  ],
};

/**
 * Full Enterprise Role → Departments / Units catalogue (30 roles).
 * Used as the target RBAC expansion map for multi-department deployments.
 */
export const ROLE_DEPARTMENTS = {
  SuperAdmin: ["All Departments"],

  Admin: [
    "Hospital Administration",
    "Department Management",
    "Staff Management",
    "Hospital Operations",
  ],

  Reception: [
    "Registration Desk",
    "Appointment Desk",
    "OPD-1",
    "OPD-2",
    "Admission Desk",
    "Discharge Desk",
    "Enquiry Desk",
  ],

  Doctor: [
    "OPD-1",
    "OPD-2",
    "Emergency",
    "General Ward",
    "Pediatric Ward",
    "Maternity Ward",
    "ICU",
    "NICU",
    "PICU",
    "Operation Theatre",
    "Speciality Departments",
  ],

  Nurse: [
    "OPD-1",
    "OPD-2",
    "Emergency",
    "General Ward",
    "Pediatric Ward",
    "Maternity Ward",
    "ICU",
    "NICU",
    "PICU",
    "Operation Theatre",
    "Recovery Room",
    "Nursing Station",
    "Injection and Dressing Room",
  ],

  Lab: [
    "Central Laboratory",
    "Diagnostic Sample Desk",
    "Pathology",
    "Microbiology",
    "Biochemistry",
    "Hematology",
    "Sample Collection Center",
  ],

  Radiology: [
    "Diagnostic Center",
    "X-Ray",
    "CT Scan",
    "MRI",
    "Ultrasound",
    "Mammography",
  ],

  Pharmacy: [
    "OPD Pharmacy",
    "IPD Pharmacy",
    "Emergency Pharmacy",
    "Central Medicine Store",
  ],

  Cashier: [
    "Billing Desk",
    "Registration Desk",
    "OPD Billing",
    "IPD Billing",
    "Emergency Billing",
    "Pharmacy Billing",
    "Diagnostic Billing",
  ],

  InsuranceOfficer: [
    "Insurance Desk",
    "TPA Desk",
    "Government Health Schemes",
    "Claims Department",
  ],

  Surgeon: [
    "Operation Theatre",
    "Surgical Ward",
    "Preoperative Room",
    "Recovery Room",
  ],

  Anesthesiologist: [
    "Operation Theatre",
    "Preoperative Room",
    "Recovery Room",
    "ICU",
  ],

  BloodBankStaff: [
    "Blood Bank",
    "Blood Collection Center",
    "Blood Storage Unit",
  ],

  Physiotherapist: [
    "Physiotherapy Department",
    "Rehabilitation Center",
  ],

  Dietitian: [
    "Nutrition Department",
    "Diet Planning",
    "Patient Food Services",
  ],

  CanteenStaff: [
    "Hospital Canteen",
    "Hospital Kitchen",
    "Patient Food Distribution",
  ],

  HR: [
    "Human Resources",
    "Recruitment",
    "Attendance",
    "Payroll",
    "Staff Scheduling",
  ],

  Accountant: [
    "Accounts Department",
    "Finance Department",
    "Expense Management",
    "Revenue Management",
  ],

  InventoryManager: [
    "Central Store",
    "Medical Supplies Store",
    "Equipment Store",
    "Consumables Store",
  ],

  ProcurementOfficer: [
    "Purchase Department",
    "Vendor Management",
    "Central Store",
  ],

  MedicalRecordsOfficer: [
    "Medical Records Department",
    "Health Information Management",
  ],

  AmbulanceStaff: [
    "Ambulance Department",
    "Emergency Transport",
  ],

  Housekeeping: [
    "Housekeeping Department",
    "Ward Cleaning",
    "Sanitation",
    "Laundry",
  ],

  MaintenanceStaff: [
    "Facility Management",
    "Biomedical Equipment",
    "Electrical Maintenance",
    "Water Supply",
    "Medical Gas Systems",
  ],

  CSSDStaff: [
    "Central Sterile Services Department",
    "Sterilization Unit",
  ],

  SecurityStaff: [
    "Hospital Security",
    "Visitor Management",
    "Entry and Exit Gates",
  ],

  QualityOfficer: [
    "Quality Assurance",
    "Infection Control",
    "Patient Safety",
    "Compliance",
  ],

  ITSupport: [
    "IT Department",
    "Technical Support",
  ],

  HospitalManagement: [
    "Management Dashboard",
    "Hospital Reports",
    "Financial Reports",
    "Operational Reports",
  ],

  Patient: ["Patient Portal"],
} as const;

export type EnterpriseRole = keyof typeof ROLE_DEPARTMENTS;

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
