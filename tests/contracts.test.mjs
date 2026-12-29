import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  ID_PREFIXES,
  formatEntityId,
  isValidEntityId,
  parseEntityPrefix,
} from "../src/contracts/ids.ts";
import {
  ROLES,
  LOCATIONS_BY_ROLE,
  ROLE_DEPARTMENTS,
  canAccess,
  canAccessLocation,
  listResourcesForRole,
} from "../src/contracts/access.ts";

test("ID contracts format and validate standard and tagged IDs", () => {
  assert.equal(formatEntityId("patient", 1), "PAT-001");
  assert.equal(formatEntityId("department", 86), "DEPT-086");
  assert.equal(formatEntityId("patient", 4821, { tag: "qr" }), "PAT-QR-4821");

  assert.equal(isValidEntityId("PAT-101", "patient"), true);
  assert.equal(isValidEntityId("PAT-QR-4821", "patient"), true);
  assert.equal(isValidEntityId("DEPT-001", "department"), true);
  assert.equal(isValidEntityId("USR-10", "user"), false);
  assert.equal(isValidEntityId("WRONG-101", "patient"), false);

  assert.equal(parseEntityPrefix("APR-QR-1234"), "approval");
  assert.equal(parseEntityPrefix("BAD-999"), null);
  assert.ok(Object.keys(ID_PREFIXES).length >= 14);
});

test("Access contracts enforce role permissions accurately", () => {
  assert.equal(ROLES.length, 41);

  // Admin has operational oversight — separated from clinical sign/delete and self-service QR
  assert.equal(canAccess("Admin", "departments", "read"), true);
  assert.equal(canAccess("Admin", "users", "create"), true);
  assert.equal(canAccess("Admin", "consultations", "delete"), false);
  assert.equal(canAccess("Admin", "qr_booking", "read"), false);

  // Doctor can approve consultations and create notes
  assert.equal(canAccess("Doctor", "consultations", "create"), true);
  assert.equal(canAccess("Doctor", "approvals", "approve"), true);
  assert.equal(canAccess("Doctor", "users", "delete"), false);

  // Patient is strictly scoped
  assert.equal(canAccess("Patient", "qr_booking", "create"), true);
  assert.equal(canAccess("Patient", "appointments", "read"), true);
  assert.equal(canAccess("Patient", "pharmacy", "read"), false);
  assert.equal(canAccess("Patient", "departments", "read"), false);
  assert.ok(listResourcesForRole("Patient").includes("appointments"));
  assert.ok(listResourcesForRole("Patient").includes("lab"));
  assert.ok(listResourcesForRole("Patient").includes("billing"));
  assert.ok(listResourcesForRole("Patient").includes("qr_booking"));
});

test("Location contracts restrict each role to assigned locations", () => {
  assert.equal(canAccessLocation("Lab", "Central Laboratory"), true);
  assert.equal(canAccessLocation("Lab", "OPD Pharmacy"), false);
  assert.equal(canAccessLocation("Pharmacy", "OPD Pharmacy"), true);
  assert.equal(canAccessLocation("Patient", "Patient Portal"), true);
  assert.equal(canAccessLocation("Patient", "Emergency"), false);
  for (const role of Object.keys(LOCATIONS_BY_ROLE)) {
    assert.ok(LOCATIONS_BY_ROLE[role].length >= 1, `${role} must have >= 1 location`);
  }
});

test("Full enterprise ROLE_DEPARTMENTS covers mapped roles with non-empty assignments", () => {
  const keys = Object.keys(ROLE_DEPARTMENTS);
  assert.ok(keys.length >= 30);
  for (const key of keys) {
    assert.ok(ROLE_DEPARTMENTS[key].length >= 1, `${key} must have >= 1 department`);
  }
  assert.deepEqual(ROLE_DEPARTMENTS.SuperAdmin, ["All Departments"]);
  assert.deepEqual(ROLE_DEPARTMENTS.Patient, ["Patient Portal"]);
});

test("Initial SQL migration file exists and contains all core tables + indexes", () => {
  const sql = fs.readFileSync(path.resolve("db/migrations/001_initial_schema.sql"), "utf8");
  for (const table of [
    "schema_migrations",
    "departments",
    "locations",
    "users",
    "patients",
    "doctors",
    "appointments",
    "consultations",
    "nursing_vitals",
    "lab_orders",
    "pharmacy_items",
    "admissions",
    "billing_records",
    "approvals",
    "stored_files",
    "activity_logs",
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`));
  }
  assert.match(sql, /idx_stored_files_expires_at/);
  assert.match(sql, /INTERVAL '180 days'/);
});
