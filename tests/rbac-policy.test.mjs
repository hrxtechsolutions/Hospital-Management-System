import test from "node:test";
import assert from "node:assert/strict";

import {
  ROLES,
  RESOURCES,
  ACTIONS,
  ACCESS_SCOPES,
  evaluateAccess,
  evaluateLocationAccess,
  canAccess,
} from "../shared/rbac/index.ts";

test("Single canonical RBAC contract defines 41 roles, expanded resources, actions & scopes", () => {
  assert.equal(ROLES.length, 41);
  assert.ok(RESOURCES.length >= 100);
  assert.ok(ACTIONS.includes("sign"));
  assert.ok(ACTIONS.includes("amend"));
  assert.ok(ACTIONS.includes("dispense"));
  assert.ok(ACTIONS.includes("collect_payment"));
  assert.deepEqual(ACCESS_SCOPES, [
    "platform",
    "hospital",
    "branch",
    "department",
    "location",
    "assigned",
    "own",
  ]);
});

test("Admin is separated from clinical sign-off, amendment, and deletion", () => {
  assert.equal(canAccess("Admin", "departments", "configure"), true);
  assert.equal(canAccess("Admin", "users", "create"), true);
  assert.equal(canAccess("Admin", "consultations", "sign"), false);
  assert.equal(canAccess("Admin", "consultations", "delete"), false);
  assert.equal(canAccess("Admin", "lab_results", "validate"), false);
  assert.equal(canAccess("Admin", "prescriptions", "delete"), false);
});

test("Patient data isolation enforces record ownership", () => {
  const patientCtx = {
    userId: "USR-108",
    roles: ["Patient"],
    hospitalId: "HOSP-01",
    patientId: "PAT-101",
  };
  assert.equal(
    evaluateAccess(patientCtx, "lab_results", "read", { patientId: "PAT-101" }).allowed,
    true,
  );
  const denied = evaluateAccess(patientCtx, "lab_results", "read", { patientId: "PAT-999" });
  assert.equal(denied.allowed, false);
  assert.match(denied.reason, /ownership/i);
});

test("Doctor access requires authorized care relationship for assigned scope", () => {
  const doctorCtx = {
    userId: "USR-103",
    roles: ["Doctor"],
    hospitalId: "HOSP-01",
    branchId: "BR-01",
    departmentIds: ["DEPT-003"],
    assignedPatientIds: ["PAT-101"],
  };
  assert.equal(
    evaluateAccess(doctorCtx, "consultations", "sign", { patientId: "PAT-101" }).allowed,
    true,
  );
  assert.equal(
    evaluateAccess(doctorCtx, "consultations", "read", { patientId: "PAT-999" }).allowed,
    false,
  );
});

test("Self-approval and deletion of signed clinical records are blocked", () => {
  const doctorCtx = {
    userId: "USR-103",
    roles: ["Doctor"],
    hospitalId: "HOSP-01",
    branchId: "BR-01",
    departmentIds: ["DEPT-003"],
    assignedPatientIds: ["PAT-101"],
  };
  const selfApprove = evaluateAccess(doctorCtx, "approvals", "approve", {
    departmentId: "DEPT-003",
    requestedByUserId: "USR-103",
  });
  assert.equal(selfApprove.allowed, false);
  assert.match(selfApprove.reason, /self-approval/i);

  const deleteSigned = evaluateAccess(
    { userId: "USR-101", roles: ["Admin"], hospitalId: "HOSP-01" },
    "files",
    "delete",
    { hospitalId: "HOSP-01", isSignedClinicalRecord: true },
  );
  assert.equal(deleteSigned.allowed, false);
  assert.match(deleteSigned.reason, /signed clinical/i);
});

test("Branch and location authorization enforce individual assignment", () => {
  const nurseCtx = {
    userId: "USR-104",
    roles: ["Nurse"],
    hospitalId: "HOSP-01",
    branchId: "BR-01",
    assignedLocations: ["General Ward"],
  };
  assert.equal(evaluateLocationAccess(nurseCtx, "General Ward").allowed, true);
  assert.equal(evaluateLocationAccess(nurseCtx, "ICU").allowed, false);
  assert.equal(evaluateLocationAccess(nurseCtx, "OPD Pharmacy").allowed, false);

  const receptionCtx = {
    userId: "USR-102",
    roles: ["Reception"],
    hospitalId: "HOSP-01",
    branchId: "BR-01",
  };
  assert.equal(
    evaluateAccess(receptionCtx, "appointments", "read", { hospitalId: "HOSP-01", branchId: "BR-01" })
      .allowed,
    true,
  );
  assert.equal(
    evaluateAccess(receptionCtx, "appointments", "read", { hospitalId: "HOSP-01", branchId: "BR-02" })
      .allowed,
    false,
  );
});
