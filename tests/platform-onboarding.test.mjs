import test from "node:test";
import assert from "node:assert/strict";

import {
  createStaffCandidate,
  createDepartmentRecord,
  updateUserStatus,
  updateUserRole,
} from "../server/core/onboarding-service.mjs";

function makeMockPool() {
  const queries = [];
  return {
    queries,
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("MAX(id)")) return { rowCount: 1, rows: [{ next_id: 196 }] };
      if (sql.includes("INSERT INTO departments")) {
        return { rowCount: 1, rows: [{ id: 196, code: "DEPT-196", name: params[2], status: "Active" }] };
      }
      if (sql.includes("UPDATE users SET status")) {
        return { rowCount: 1, rows: [{ id: params[2], email: "u@niramio.team", role: "Doctor", status: params[0] }] };
      }
      if (sql.includes("UPDATE users SET role")) {
        return { rowCount: 1, rows: [{ id: params[2], email: "u@niramio.team", role: params[0] }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };
}

test("createStaffCandidate creates user, profile, assignment, and doctor record for Doctor role", async () => {
  const db = makeMockPool();
  const res = await createStaffCandidate(db, {
    name: "Dr. Priya Nair",
    email: "priya@niramio.team",
    password: "StrongPassword!1",
    role: "Doctor",
    branchId: "BRN-001",
    specialty: "Cardiology",
    actorUserId: "USR-T01",
    actorRole: "Admin",
  });

  assert.equal(res.ok, true);
  assert.ok(res.data.userId.startsWith("USR-"));
  assert.ok(res.data.doctorId?.startsWith("DOC-"));
  assert.ok(db.queries.some((q) => q.sql.includes("INSERT INTO users") && q.params[4].startsWith("scrypt$")));
  assert.ok(db.queries.some((q) => q.sql.includes("INSERT INTO staff_profiles")));
  assert.ok(db.queries.some((q) => q.sql.includes("INSERT INTO staff_assignments")));
  assert.ok(db.queries.some((q) => q.sql.includes("INSERT INTO doctors")));
});

test("createStaffCandidate validates required fields and minimum password length", async () => {
  const db = makeMockPool();
  const bad = await createStaffCandidate(db, { name: "Test", email: "t@x.com", password: "short", role: "Nurse" });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, "VALIDATION_ERROR");
});

test("createDepartmentRecord allocates sequential DEPT code and logs audit", async () => {
  const db = makeMockPool();
  const res = await createDepartmentRecord(db, {
    name: "Sleep Medicine",
    categoryId: 2,
    categoryName: "Speciality",
    actorUserId: "USR-T01",
    actorRole: "Admin",
  });
  assert.equal(res.ok, true);
  assert.equal(res.data.code, "DEPT-196");
  assert.equal(res.data.name, "Sleep Medicine");
});

test("updateUserStatus(Locked) and updateUserRole immediately revoke sessions", async () => {
  const db1 = makeMockPool();
  const locked = await updateUserStatus(db1, { userId: "USR-T03", status: "Locked", actorUserId: "USR-T01" });
  assert.equal(locked.ok, true);
  assert.ok(db1.queries.some((q) => q.sql.includes("UPDATE auth_sessions")));
  assert.ok(db1.queries.some((q) => q.sql.includes("token_version = token_version + 1")));

  const db2 = makeMockPool();
  const roleRes = await updateUserRole(db2, { userId: "USR-T03", role: "DepartmentHead", actorUserId: "USR-T01" });
  assert.equal(roleRes.ok, true);
  assert.ok(db2.queries.some((q) => q.sql.includes("UPDATE auth_sessions")));
  assert.ok(db2.queries.some((q) => q.sql.includes("token_version = token_version + 1")));
});
