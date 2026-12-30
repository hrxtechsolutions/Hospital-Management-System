/**
 * Frozen Entity & Table Ownership Matrix for D1–D5 (Modular Monolith).
 * Rule: Only the `owner` domain may execute direct INSERT/UPDATE/DELETE statements
 * on its tables. Other domains MUST use read-only queries, shared module interfaces,
 * or domain events.
 */

import type { DomainId } from "./events.ts";

export interface DomainDefinition {
  id: DomainId;
  name: string;
  scope: string;
  defaultBasePath: string;
}

export const DOMAINS: Record<DomainId, DomainDefinition> = {
  D1: {
    id: "D1",
    name: "Platform, Identity & Governance",
    scope: "Auth, RBAC, users, locations, audit logs, system settings, migrations",
    defaultBasePath: "/api/v1/platform",
  },
  D2: {
    id: "D2",
    name: "Patient Access & Front Desk",
    scope: "Patients, doctors schedule, appointments, queue, QR booking, admissions & discharges",
    defaultBasePath: "/api/v1/patients",
  },
  D3: {
    id: "D3",
    name: "Clinical Care & Inpatient",
    scope: "Consultations, nursing vitals, care plans, wards, beds, ICU/NICU/PICU, OT",
    defaultBasePath: "/api/v1/clinical",
  },
  D4: {
    id: "D4",
    name: "Diagnostics & Pharmacy",
    scope: "Central lab, lab orders/results, radiology, blood bank, pharmacy & medicine stock",
    defaultBasePath: "/api/v1/diagnostics",
  },
  D5: {
    id: "D5",
    name: "Finance, Departments & Operations",
    scope: "Billing, payments, refunds, insurance, 195 departments, approvals, files, operations",
    defaultBasePath: "/api/v1/operations",
  },
};

export interface EntityOwnershipEntry {
  table: string;
  idPrefix: string | null;
  owner: DomainId;
  readers: readonly DomainId[];
  description: string;
}

/**
 * Complete ownership map matching `db/migrations/001_initial_schema.sql`.
 */
export const ENTITY_OWNERSHIP: readonly EntityOwnershipEntry[] = [
  // D1 — Platform, Identity & Governance
  {
    table: "schema_migrations",
    idPrefix: null,
    owner: "D1",
    readers: ["D1"],
    description: "Versioned SQL migration ledger",
  },
  {
    table: "users",
    idPrefix: "USR",
    owner: "D1",
    readers: ["D2", "D3", "D4", "D5"],
    description: "System accounts, roles, credentials, and account status",
  },
  {
    table: "locations",
    idPrefix: "LOC",
    owner: "D1",
    readers: ["D2", "D3", "D4", "D5"],
    description: "Canonical hospital location master and role eligibility",
  },
  {
    table: "activity_logs",
    idPrefix: null,
    owner: "D1",
    readers: ["D1", "D5"],
    description: "Append-only operational and security audit trail",
  },

  // D2 — Patient Access & Front Desk
  {
    table: "patients",
    idPrefix: "PAT",
    owner: "D2",
    readers: ["D3", "D4", "D5"],
    description: "Master patient index (demographics, allergies, emergency contact)",
  },
  {
    table: "doctors",
    idPrefix: "DOC",
    owner: "D2",
    readers: ["D3", "D4", "D5"],
    description: "Doctor directory, specialties, working days, and consultation hours",
  },
  {
    table: "appointments",
    idPrefix: "APT",
    owner: "D2",
    readers: ["D3", "D4", "D5"],
    description: "OPD/QR bookings, visit slots, locations, and visit lifecycle",
  },
  {
    table: "admissions",
    idPrefix: "ADM",
    owner: "D2",
    readers: ["D3", "D4", "D5"],
    description: "IPD admissions, ward/bed transfers, and discharge records",
  },

  // D3 — Clinical Care & Inpatient
  {
    table: "consultations",
    idPrefix: "CON",
    owner: "D3",
    readers: ["D2", "D4", "D5"],
    description: "SOAP notes, diagnoses, treatment plans, prescriptions, and lab orders",
  },
  {
    table: "nursing_vitals",
    idPrefix: "VIT",
    owner: "D3",
    readers: ["D2", "D4"],
    description: "Recorded vital signs (BP, pulse, temperature, SpO2)",
  },

  // D4 — Diagnostics & Pharmacy
  {
    table: "lab_orders",
    idPrefix: "LAB",
    owner: "D4",
    readers: ["D2", "D3", "D5"],
    description: "Diagnostic lab orders, reference ranges, flags, and verified results",
  },
  {
    table: "pharmacy_items",
    idPrefix: "RX",
    owner: "D4",
    readers: ["D2", "D3", "D5"],
    description: "Medicine stock, batches, expiry dates, and dispensing records",
  },

  // D5 — Finance, Departments & Operations
  {
    table: "billing_records",
    idPrefix: "BIL",
    owner: "D5",
    readers: ["D2", "D3", "D4"],
    description: "Invoices, part payments, refunds, and financial settlement status",
  },
  {
    table: "departments",
    idPrefix: "DEPT",
    owner: "D5",
    readers: ["D1", "D2", "D3", "D4"],
    description: "195-department hospital directory, categories, and linked modules",
  },
  {
    table: "approvals",
    idPrefix: "APR",
    owner: "D5",
    readers: ["D1", "D2", "D3", "D4"],
    description: "Cross-domain approval queue (including QR doctor approval gate)",
  },
  {
    table: "stored_files",
    idPrefix: "FILE",
    owner: "D5",
    readers: ["D1", "D2", "D3", "D4"],
    description: "Uploaded document metadata, binary payloads, and 180-day retention",
  },
] as const;

export function getTableOwner(tableName: string): DomainId | null {
  const entry = ENTITY_OWNERSHIP.find((item) => item.table === tableName);
  return entry ? entry.owner : null;
}

export function getTablesOwnedBy(domain: DomainId): string[] {
  return ENTITY_OWNERSHIP.filter((item) => item.owner === domain).map((item) => item.table);
}
