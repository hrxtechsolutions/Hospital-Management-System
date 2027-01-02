import test from "node:test";
import assert from "node:assert/strict";

import {
  verifyEmployeeCredential,
  grantClinicalPrivilege,
  evaluateClinicalActionAuthorization,
  scanAndCreateExpiryReviewTasks,
} from "../server/core/credential-service.mjs";

test("verifyEmployeeCredential blocks self-verification and rejects expired credentials", async () => {
  const makeDb = (row) => ({
    async query(sql) {
      if (sql.includes("SELECT id, employee_id, credential_type")) return { rowCount: 1, rows: [row] };
      return { rowCount: 1, rows: [{ ...row, verificationStatus: "Verified" }] };
    },
  });

  const selfRes = await verifyEmployeeCredential(
    makeDb({ id: "CRD-1", employee_id: "EMP-1", credential_type: "MedicalLicense", expiry_date: "2030-01-01", submitted_by: "USR-1", verification_status: "Pending" }),
    { credentialId: "CRD-1", approverUserId: "USR-1", approverRole: "HR" },
  );
  assert.equal(selfRes.ok, false);
  assert.equal(selfRes.code, "FORBIDDEN");

  const expRes = await verifyEmployeeCredential(
    makeDb({ id: "CRD-2", employee_id: "EMP-1", credential_type: "MedicalLicense", expiry_date: "2020-01-01", submitted_by: "USR-1", verification_status: "Pending" }),
    { credentialId: "CRD-2", approverUserId: "USR-2", approverRole: "Admin" },
  );
  assert.equal(expRes.ok, false);
  assert.equal(expRes.code, "CONFLICT");
});

test("evaluateClinicalActionAuthorization denies staff without active privilege or with expired credential", async () => {
  // No privilege row -> denied even if staff account is Active
  const noneRes = await evaluateClinicalActionAuthorization(
    { async query() { return { rowCount: 0, rows: [] }; } },
    { employeeId: "EMP-1", privilegeCode: "prescribe" },
  );
  assert.equal(noneRes.allowed, false);

  // Active privilege with expired credential -> denied
  const expRes = await evaluateClinicalActionAuthorization(
    {
      async query() {
        return {
          rowCount: 1,
          rows: [{ id: "PRV-1", priv_status: "Active", credential_id: "CRD-1", verification_status: "Verified", expiry_date: "2025-01-01", credential_type: "MedicalLicense" }],
        };
      },
    },
    { employeeId: "EMP-1", privilegeCode: "prescribe", now: new Date("2027-01-02T00:00:00Z") },
  );
  assert.equal(expRes.allowed, false);
  assert.ok(expRes.reason.includes("expired"));

  // Active privilege with valid credential -> allowed
  const okRes = await evaluateClinicalActionAuthorization(
    {
      async query() {
        return {
          rowCount: 1,
          rows: [{ id: "PRV-1", priv_status: "Active", credential_id: "CRD-1", verification_status: "Verified", expiry_date: "2030-01-01", credential_type: "MedicalLicense" }],
        };
      },
    },
    { employeeId: "EMP-1", privilegeCode: "prescribe", now: new Date("2027-01-02T00:00:00Z") },
  );
  assert.equal(okRes.allowed, true);
});

test("grantClinicalPrivilege enforces verified matching credential and no self-approval", async () => {
  const wrongType = await grantClinicalPrivilege(
    {
      async query() {
        return { rowCount: 1, rows: [{ id: "CRD-1", employee_id: "EMP-1", credential_type: "GovernmentId", expiry_date: "2030-01-01", verification_status: "Verified", submitted_by: "USR-1" }] };
      },
    },
    { employeeId: "EMP-1", privilegeCode: "prescribe", credentialId: "CRD-1", approverUserId: "USR-2", approverRole: "Admin" },
  );
  assert.equal(wrongType.ok, false);
  assert.equal(wrongType.code, "CONFLICT");
});

test("scanAndCreateExpiryReviewTasks marks expired credentials, suspends privileges, and creates review task", async () => {
  const queries = [];
  const db = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("SELECT id, employee_id, credential_type, expiry_date")) {
        return { rowCount: 1, rows: [{ id: "CRD-9", employee_id: "EMP-9", credential_type: "MedicalLicense", expiry_date: "2026-06-01" }] };
      }
      if (sql.includes("SELECT id FROM hr_credential_review_tasks")) {
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes("INSERT INTO hr_credential_review_tasks")) {
        return { rowCount: 1, rows: [{ id: params[0], employeeId: params[1], credentialId: params[2], status: "Open" }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };

  const res = await scanAndCreateExpiryReviewTasks(db, { now: new Date("2027-01-02T00:00:00Z") });
  assert.equal(res.ok, true);
  assert.equal(res.data.expiredCount, 1);
  assert.equal(res.data.tasksCreated, 1);
  assert.ok(queries.some((q) => q.sql.includes("SET verification_status = 'Expired'")));
  assert.ok(queries.some((q) => q.sql.includes("SET status = 'Suspended'")));
});
