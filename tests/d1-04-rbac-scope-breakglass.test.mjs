import test from "node:test";
import assert from "node:assert/strict";

import {
  evaluateScopedRequest,
  grantEmergencyAccess,
  reviewEmergencyAccess,
  canReceiveScopedEvent,
} from "../server/core/scope-guard.mjs";

test("cross-branch access is denied even for guessed patient IDs", () => {
  const actorScope = {
    userId: "USR-T03",
    role: "Doctor",
    roles: ["Doctor"],
    branchIds: ["BRN-001"],
    departmentIds: [1],
    assignedLocations: ["OPD-1"],
    assignedPatientIds: ["PAT-101"],
  };

  const crossBranch = evaluateScopedRequest({
    actorScope,
    resource: "patients",
    action: "read",
    target: { branchId: "BRN-002", patientId: "PAT-999" },
  });
  assert.equal(crossBranch.allowed, false);
  assert.match(crossBranch.reason, /Cross-branch/);
});

test("ambient clinical access is denied to Admin without break-glass grant", () => {
  const adminScope = {
    userId: "USR-T01",
    role: "Admin",
    roles: ["Admin"],
    branchIds: ["BRN-001"],
    departmentIds: [],
    assignedLocations: [],
    assignedPatientIds: [],
  };

  const ambient = evaluateScopedRequest({
    actorScope: adminScope,
    resource: "consultations",
    action: "read",
    target: { branchId: "BRN-001", patientId: "PAT-101" },
  });
  assert.equal(ambient.allowed, false);
  assert.match(ambient.reason, /Ambient clinical access is denied/);

  // Active unexpired break-glass allows READ only
  const activeGrant = { id: "EMG-1", expires_at: new Date(Date.now() + 600_000).toISOString() };
  const readAllowed = evaluateScopedRequest({
    actorScope: adminScope,
    resource: "consultations",
    action: "read",
    target: { branchId: "BRN-001", patientId: "PAT-101" },
    emergencyGrant: activeGrant,
  });
  assert.equal(readAllowed.allowed, true);
  assert.equal(readAllowed.breakGlass, true);

  const editDenied = evaluateScopedRequest({
    actorScope: adminScope,
    resource: "consultations",
    action: "update",
    target: { branchId: "BRN-001", patientId: "PAT-101" },
    emergencyGrant: activeGrant,
  });
  assert.equal(editDenied.allowed, false);

  // Expired break-glass is denied again
  const expiredGrant = { id: "EMG-2", expires_at: new Date(Date.now() - 1000).toISOString() };
  const afterExpiry = evaluateScopedRequest({
    actorScope: adminScope,
    resource: "consultations",
    action: "read",
    target: { branchId: "BRN-001", patientId: "PAT-101" },
    emergencyGrant: expiredGrant,
  });
  assert.equal(afterExpiry.allowed, false);
});

test("patient ownership blocks cross-patient reads on guessed IDs", () => {
  const patientScope = {
    userId: "USR-T08",
    role: "Patient",
    roles: ["Patient"],
    branchIds: ["BRN-001"],
    patientId: "PAT-101",
  };
  const own = evaluateScopedRequest({
    actorScope: patientScope,
    resource: "lab_results",
    action: "read",
    target: { branchId: "BRN-001", patientId: "PAT-101" },
  });
  const other = evaluateScopedRequest({
    actorScope: patientScope,
    resource: "lab_results",
    action: "read",
    target: { branchId: "BRN-001", patientId: "PAT-102" },
  });
  assert.equal(own.allowed, true);
  assert.equal(other.allowed, false);
});

test("break-glass requires reason, logs audit, and blocks self-review", async () => {
  const queries = [];
  const db = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("SELECT id, user_id")) {
        return { rowCount: 1, rows: [{ id: "EMG-1234", user_id: "USR-T01", branch_id: "BRN-001", patient_id: "PAT-101" }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };

  const bad = await grantEmergencyAccess(db, {
    userId: "USR-T01",
    userRole: "Admin",
    patientId: "PAT-101",
    reason: "short",
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, "VALIDATION_ERROR");

  const good = await grantEmergencyAccess(db, {
    userId: "USR-T01",
    userRole: "Admin",
    patientId: "PAT-101",
    branchId: "BRN-001",
    reason: "Urgent escalation review requested by duty ER physician",
    durationMinutes: 30,
  });
  assert.equal(good.ok, true);
  assert.ok(queries.some((q) => q.sql.includes("INSERT INTO emergency_access_grants")));
  assert.ok(queries.some((q) => q.sql.includes("INSERT INTO audit_logs")));

  const selfReview = await reviewEmergencyAccess(db, {
    grantId: "EMG-1234",
    reviewerUserId: "USR-T01",
    reviewerRole: "Admin",
    reviewStatus: "Approved",
  });
  assert.equal(selfReview.ok, false);
  assert.equal(selfReview.code, "FORBIDDEN");

  const peerFlag = await reviewEmergencyAccess(db, {
    grantId: "EMG-1234",
    reviewerUserId: "USR-Q01",
    reviewerRole: "QualityOfficer",
    reviewStatus: "Flagged",
    reviewNotes: "Missing ER escalation ticket",
  });
  assert.equal(peerFlag.ok, true);
  assert.equal(peerFlag.data.revokedOnFlag, true);
});

test("canReceiveScopedEvent filters cross-branch and cross-patient SSE events", () => {
  const doctorScope = { userId: "USR-T03", role: "Doctor", branchIds: ["BRN-001"] };
  assert.equal(canReceiveScopedEvent(doctorScope, { payload: { branchId: "BRN-001" } }), true);
  assert.equal(canReceiveScopedEvent(doctorScope, { payload: { branchId: "BRN-002" } }), false);

  const patientScope = { userId: "USR-T08", role: "Patient", branchIds: ["BRN-001"], patientId: "PAT-101" };
  assert.equal(canReceiveScopedEvent(patientScope, { entityId: "PAT-101", payload: { branchId: "BRN-001" } }), true);
  assert.equal(canReceiveScopedEvent(patientScope, { entityId: "PAT-102", payload: { branchId: "BRN-001" } }), false);
});
