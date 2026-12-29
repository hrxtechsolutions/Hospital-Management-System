/**
 * Single canonical role definition for niramio HMS (41 predefined enterprise roles).
 * Hospitals may enable, disable, or extend these via database-driven custom roles.
 */
export const ROLES = [
  // Administration
  "SuperAdmin",
  "Admin",
  "HospitalManagement",
  "DepartmentHead",
  "BranchManager",

  // Patient services
  "Reception",
  "AdmissionOfficer",
  "DischargeOfficer",
  "Patient",

  // Clinical
  "Doctor",
  "Surgeon",
  "Anesthesiologist",
  "Nurse",
  "NursingSupervisor",
  "Physiotherapist",
  "Dietitian",

  // Diagnostics
  "Lab",
  "Pathologist",
  "LabTechnician",
  "Radiologist",
  "RadiologyTechnician",
  "BloodBankStaff",

  // Pharmacy
  "Pharmacy",
  "PharmacyTechnician",

  // Finance
  "Cashier",
  "Accountant",
  "InsuranceOfficer",

  // Human resources
  "HR",

  // Supply chain
  "InventoryManager",
  "ProcurementOfficer",

  // Hospital operations
  "MedicalRecordsOfficer",
  "AmbulanceStaff",
  "CanteenStaff",
  "Housekeeping",
  "MaintenanceStaff",
  "CSSDStaff",
  "SecurityStaff",

  // Compliance and technology
  "QualityOfficer",
  "InfectionControlOfficer",
  "Auditor",
  "ITSupport",
] as const;

export type Role = (typeof ROLES)[number];
