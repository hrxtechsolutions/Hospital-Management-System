/**
 * D2-01 Foundational Contracts: Patient Identity, MRN, Encounters, OPD & Patient Portal
 * -----------------------------------------------------------------------------------
 * Scope: TypeScript interfaces, lifecycle states, ownership rules, and API DTO contracts
 * for Developer D2 (Patient Access, OPD & Patient Portal).
 *
 * Status: Foundational contract definitions only (no runtime side effects).
 * Dependencies:
 * - D1: Hospital/Branch isolation, authentication, shared RBAC (`./access.ts`), ID contracts (`./ids.ts`)
 * - D3: Emergency, IPD, nursing, medication administration, ICU, surgery & clinical discharge
 * - D4: Diagnostics, laboratory, radiology, verified results, pharmacy & dispensing
 * - D5: Billing, finance, insurance & hospital support services
 */

import type { Role } from "./access.ts";

// ---------------------------------------------------------------------------
// 1. Separated & Interconnected Identifiers (Confirm MRN format with D1)
// ---------------------------------------------------------------------------

/** Canonical Patient ID (aligned with ID_PREFIXES.patient = "PAT") */
export type PatientId = `PAT-${string}`;

/** Proposed Hospital-Assigned Medical Record Number (confirm with D1 before migration) */
export type MedicalRecordNumber = `MRN-${number}-${string}`;

/** Appointment ID (aligned with ID_PREFIXES.appointment = "APT") */
export type AppointmentId = `APT-${string}`;

/** Encounter ID — one per clinical visit/episode (proposed prefix "ENC") */
export type EncounterId = `ENC-${string}`;

/** Clinical Note / Consultation ID (aligned with ID_PREFIXES.consultation = "CON") */
export type ClinicalNoteId = `CON-${string}`;

/** Diagnostic / Clinical Order ID (proposed prefix "ORD", consumed by D4) */
export type ClinicalOrderId = `ORD-${string}`;

/** Prescription ID (aligned with ID_PREFIXES.pharmacy = "RX", dispensed by D4) */
export type PrescriptionId = `RX-${string}`;

/** Referral ID (proposed prefix "REF") */
export type ReferralId = `REF-${string}`;

/** Financial Transaction / Bill ID (D5-owned, aligned with ID_PREFIXES.billing = "BIL") */
export type FinancialTransactionId = `BIL-${string}`;

export interface IdentifierBundle {
  patientId: PatientId;
  mrn: MedicalRecordNumber;
  appointmentId?: AppointmentId;
  encounterId?: EncounterId;
  clinicalNoteId?: ClinicalNoteId;
  orderIds?: ClinicalOrderId[];
  prescriptionIds?: PrescriptionId[];
  referralIds?: ReferralId[];
  financialTransactionId?: FinancialTransactionId;
}

// ---------------------------------------------------------------------------
// 2. Lifecycle State Definitions
// ---------------------------------------------------------------------------

export type PatientStatus = "Active" | "Inactive" | "Merged" | "Deceased";

export type IdentityVerificationStatus =
  | "Verified"
  | "UnverifiedEmergency"
  | "PendingDuplicateReview";

export type AppointmentStatus =
  | "Scheduled"
  | "Confirmed"
  | "CheckedIn"
  | "InConsultation"
  | "Completed"
  | "Cancelled"
  | "NoShow"
  | "Rescheduled";

export type QueueTokenStatus =
  | "Waiting"
  | "Called"
  | "InConsultation"
  | "Completed"
  | "Skipped"
  | "Cancelled";

export type EncounterType = "OPD" | "Emergency" | "IPD" | "Telemedicine";

export type EncounterStatus =
  | "Planned"
  | "Arrived"
  | "InProgress"
  | "Completed"
  | "Admitted"
  | "Cancelled";

export type ClinicalNoteStatus = "Draft" | "Signed" | "Amended";

export type ClinicalOrderStatus =
  | "Draft"
  | "Signed"
  | "InProgress"
  | "VerifiedByD4"
  | "ReleasedToPatient"
  | "Cancelled";

export type PrescriptionStatus =
  | "Draft"
  | "Signed"
  | "DispensedByD4"
  | "PartiallyDispensed"
  | "Cancelled";

export type ReferralStatus = "Requested" | "Accepted" | "Completed" | "Declined";

/**
 * Result verification (D4) is strictly separate from patient release (D2/Clinician).
 * A verified result MUST NOT be exposed to patients/caregivers until releaseStatus === "Released".
 */
export type DiagnosticResultReleaseStatus =
  | "PendingVerification"
  | "VerifiedHold"
  | "Released"
  | "Revoked";

// ---------------------------------------------------------------------------
// 3. Core Entity Contracts (Proposed D2-01 Schema Alignment)
// ---------------------------------------------------------------------------

export interface PatientRecord {
  id: PatientId;
  mrn: MedicalRecordNumber | null;
  hospitalId: string;
  homeBranchId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  dob: string; // ISO YYYY-MM-DD
  sex: "Female" | "Male" | "Other" | "PreferNotToSay";
  phone?: string;
  email?: string;
  address?: string;
  emergencyContact?: string;
  bloodGroup?: string;
  allergies?: string;
  conditions?: string;
  insuranceProvider?: string;
  identityStatus: IdentityVerificationStatus;
  status: PatientStatus;
  registrationDate: string; // ISO timestamp
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentRecord {
  id: AppointmentId;
  hospitalId: string;
  branchId: string;
  departmentId: number;
  patientId: PatientId;
  doctorId: string;
  visitDate: string; // YYYY-MM-DD
  visitTime: string; // HH:mm
  reason?: string;
  source: "Desk" | "QR" | "Portal";
  status: AppointmentStatus;
  encounterId?: EncounterId;
  createdAt: string;
  updatedAt: string;
}

export interface QueueTokenRecord {
  tokenNumber: string; // e.g., OPD1-014
  hospitalId: string;
  branchId: string;
  departmentId: number;
  appointmentId?: AppointmentId;
  encounterId: EncounterId;
  patientId: PatientId;
  doctorId: string;
  priority: "Normal" | "Urgent" | "Emergency";
  status: QueueTokenStatus;
  issuedAt: string;
}

export interface ClinicalEncounterRecord {
  id: EncounterId;
  hospitalId: string;
  branchId: string;
  departmentId: number;
  patientId: PatientId;
  appointmentId?: AppointmentId;
  doctorId: string;
  encounterType: EncounterType;
  status: EncounterStatus;
  chiefComplaint?: string;
  startedAt: string;
  endedAt?: string;
  handoffTarget?: "D3_IPD" | "D3_Emergency" | "FollowUp" | "Discharged";
}

export interface ClinicalOrderContract {
  id: ClinicalOrderId;
  encounterId: EncounterId;
  patientId: PatientId;
  orderedByDoctorId: string;
  orderCategory: "Laboratory" | "Radiology" | "Procedure";
  testName: string;
  clinicalIndication?: string;
  priority: "Routine" | "Urgent" | "STAT";
  status: ClinicalOrderStatus;
  signedAt?: string;
  verifiedByD4At?: string;
  releasedToPatientAt?: string;
  releasedByClinicianId?: string;
}

export interface PrescriptionContract {
  id: PrescriptionId;
  encounterId: EncounterId;
  patientId: PatientId;
  prescribedByDoctorId: string;
  medicationName: string;
  dosage: string;
  frequency: string;
  durationDays: number;
  quantity: number;
  instructions?: string;
  status: PrescriptionStatus;
  signedAt?: string;
}

export interface ReferralContract {
  id: ReferralId;
  encounterId: EncounterId;
  patientId: PatientId;
  fromDoctorId: string;
  toDepartmentId: number;
  toDoctorId?: string;
  reason: string;
  urgency: "Routine" | "Urgent";
  status: ReferralStatus;
  createdAt: string;
}

export interface PortalReleasedRecord {
  recordId: string;
  recordType: "EncounterSummary" | "DiagnosticReport" | "Prescription" | "DischargeSummary";
  patientId: PatientId;
  encounterId: EncounterId;
  title: string;
  releaseStatus: Extract<DiagnosticResultReleaseStatus, "Released">;
  verifiedAt?: string;
  releasedAt: string;
  releasedBy: string;
}

// ---------------------------------------------------------------------------
// 4. API Request & Response Contracts (Proposed D2-01 Draft)
// ---------------------------------------------------------------------------

export interface ApiErrorResponse {
  ok: false;
  error: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface RegisterPatientRequest {
  firstName: string;
  lastName: string;
  dob: string;
  sex: PatientRecord["sex"];
  phone?: string;
  email?: string;
  address?: string;
  emergencyContact?: string;
  bloodGroup?: string;
  allergies?: string;
  conditions?: string;
  insuranceProvider?: string;
  homeBranchId: string;
  confirmNotDuplicate?: boolean;
}

export interface RegisterPatientSuccessResponse {
  ok: true;
  patient: PatientRecord;
}

export interface DuplicateCandidate {
  patientId: PatientId;
  mrn: MedicalRecordNumber | null;
  fullName: string;
  dob: string;
  phoneMasked?: string;
  homeBranchId: string;
}

export interface DuplicatePatientConflictResponse {
  ok: false;
  error: "DUPLICATE_PATIENT_REVIEW_REQUIRED";
  message: string;
  candidates: DuplicateCandidate[];
}

export interface PatientSearchQuery {
  q: string; // MRN, name, or phone
  limit?: number; // Default 25, max 50
  offset?: number;
}

/** Minimal PII returned by search to avoid leaking clinical notes */
export interface PatientSearchSummary {
  id: PatientId;
  mrn: MedicalRecordNumber | null;
  fullName: string;
  dob: string;
  sex: PatientRecord["sex"];
  phoneMasked?: string;
  status: PatientStatus;
}

export interface PatientSearchResponse {
  ok: true;
  total: number;
  limit: number;
  offset: number;
  items: PatientSearchSummary[];
}

export interface CheckInRequest {
  appointmentId?: AppointmentId;
  patientId: PatientId;
  branchId: string;
  departmentId: number;
  doctorId: string;
  priority?: QueueTokenRecord["priority"];
}

export interface CheckInResponse {
  ok: true;
  encounter: ClinicalEncounterRecord;
  token: QueueTokenRecord;
}

// ---------------------------------------------------------------------------
// 5. Patient Ownership & Access Matrix Contract (Aligned with D1 RBAC)
// ---------------------------------------------------------------------------

export type PatientAccessRole =
  | Extract<
      Role,
      | "Reception"
      | "Doctor"
      | "Nurse"
      | "Patient"
      | "MedicalRecordsOfficer"
      | "Admin"
      | "Lab"
      | "Pharmacy"
    >
  | "Caregiver"; // Requires D1 role & patient_consents integration

export interface PatientDataAccessRule {
  role: PatientAccessRole;
  scope: "hospital" | "branch" | "department" | "assigned" | "own" | "consent";
  canRegisterPatient: boolean;
  canSearchMinimalPii: boolean;
  canReadDemographics: boolean;
  canWriteClinicalChart: boolean;
  canReadUnverifiedResults: boolean;
  canReleaseResultsToPatient: boolean;
  notes: string;
}

export const PATIENT_ACCESS_MATRIX: readonly PatientDataAccessRule[] = [
  {
    role: "Reception",
    scope: "branch",
    canRegisterPatient: true,
    canSearchMinimalPii: true,
    canReadDemographics: true,
    canWriteClinicalChart: false,
    canReadUnverifiedResults: false,
    canReleaseResultsToPatient: false,
    notes: "Demographics, duplicate review, appointments, and OPD check-in only.",
  },
  {
    role: "Doctor",
    scope: "assigned",
    canRegisterPatient: false,
    canSearchMinimalPii: true,
    canReadDemographics: true,
    canWriteClinicalChart: true,
    canReadUnverifiedResults: false,
    canReleaseResultsToPatient: true,
    notes: "Full chart, encounters, signed orders, prescriptions, and result release for assigned patients.",
  },
  {
    role: "Nurse",
    scope: "assigned",
    canRegisterPatient: false,
    canSearchMinimalPii: true,
    canReadDemographics: true,
    canWriteClinicalChart: false,
    canReadUnverifiedResults: false,
    canReleaseResultsToPatient: false,
    notes: "Vitals, triage, and nursing notes for assigned patients/location.",
  },
  {
    role: "Patient",
    scope: "own",
    canRegisterPatient: false,
    canSearchMinimalPii: false,
    canReadDemographics: true,
    canWriteClinicalChart: false,
    canReadUnverifiedResults: false,
    canReleaseResultsToPatient: false,
    notes: "Own record only; sees diagnostic reports only when releaseStatus === 'Released'.",
  },
  {
    role: "Caregiver",
    scope: "consent",
    canRegisterPatient: false,
    canSearchMinimalPii: false,
    canReadDemographics: true,
    canWriteClinicalChart: false,
    canReadUnverifiedResults: false,
    canReleaseResultsToPatient: false,
    notes: "Read-only released records scoped by active patient_consents (pending D1 role support).",
  },
  {
    role: "MedicalRecordsOfficer",
    scope: "hospital",
    canRegisterPatient: false,
    canSearchMinimalPii: true,
    canReadDemographics: true,
    canWriteClinicalChart: false,
    canReadUnverifiedResults: false,
    canReleaseResultsToPatient: false,
    notes: "Hospital-wide MRN governance, identity correction audit, and legal chart export.",
  },
  {
    role: "Admin",
    scope: "hospital",
    canRegisterPatient: true,
    canSearchMinimalPii: true,
    canReadDemographics: true,
    canWriteClinicalChart: false,
    canReadUnverifiedResults: false,
    canReleaseResultsToPatient: false,
    notes: "Operational oversight; blocked from clinical sign-off/amendment per D1 policy.",
  },
  {
    role: "Lab",
    scope: "department",
    canRegisterPatient: false,
    canSearchMinimalPii: true,
    canReadDemographics: false,
    canWriteClinicalChart: false,
    canReadUnverifiedResults: true,
    canReleaseResultsToPatient: false,
    notes: "D4 diagnostics: reads ordered tests & verifies results; does not auto-release to portal.",
  },
  {
    role: "Pharmacy",
    scope: "department",
    canRegisterPatient: false,
    canSearchMinimalPii: true,
    canReadDemographics: false,
    canWriteClinicalChart: false,
    canReadUnverifiedResults: false,
    canReleaseResultsToPatient: false,
    notes: "D4 pharmacy: reads signed prescriptions & dispenses medication.",
  },
] as const;
