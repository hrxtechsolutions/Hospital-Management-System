import test from "node:test";
import assert from "node:assert/strict";

import {
  resolveStaffCategory,
  buildOnboardingChecklist,
  approveRequisition,
  createVacancy,
  approveOfferAndHire,
  toggleOnboardingChecklistItem,
  separateEmployee,
} from "../server/core/hr-service.mjs";

test("resolveStaffCategory and buildOnboardingChecklist tailor items by role category", () => {
  assert.equal(resolveStaffCategory("Doctor"), "Doctor");
  assert.equal(resolveStaffCategory("Nurse"), "Nurse");
  assert.equal(resolveStaffCategory("LabTechnician"), "Diagnostics");
  assert.equal(resolveStaffCategory("Housekeeping"), "Support");

  const docList = buildOnboardingChecklist("Doctor");
  assert.ok(docList.some((i) => i.key === "medical_license"));
  assert.ok(docList.some((i) => i.key === "privileging"));

  const nurseList = buildOnboardingChecklist("Nurse");
  assert.ok(nurseList.some((i) => i.key === "nursing_license"));

  const supportList = buildOnboardingChecklist("Support");
  assert.equal(supportList.length, 5);
});

test("approveRequisition blocks self-approval and createVacancy requires Approved requisition", async () => {
  const db = {
    async query(sql) {
      if (sql.includes("SELECT id, requested_by")) {
        return { rowCount: 1, rows: [{ id: "REQ-1", requested_by: "USR-HR1", branch_id: "BRN-001", department_id: 1 }] };
      }
      if (sql.includes("SELECT id, branch_id, department_id, title, status")) {
        return { rowCount: 1, rows: [{ id: "REQ-1", branch_id: "BRN-001", department_id: 1, title: "Cardiologist", status: "PendingApproval" }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };

  const selfApprove = await approveRequisition(db, {
    requisitionId: "REQ-1",
    approverUserId: "USR-HR1",
    approverRole: "HR",
  });
  assert.equal(selfApprove.ok, false);
  assert.equal(selfApprove.code, "FORBIDDEN");

  const unapprovedVac = await createVacancy(db, { requisitionId: "REQ-1" });
  assert.equal(unapprovedVac.ok, false);
  assert.equal(unapprovedVac.code, "CONFLICT");
});

test("approveOfferAndHire blocks self-approval, blocks duplicate hire, and creates employee + checklist", async () => {
  const offerRow = {
    id: "OFR-1",
    applicant_id: "APP-1",
    branch_id: "BRN-001",
    department_id: 1,
    role_code: "Doctor",
    staff_category: "Doctor",
    joining_date: "2027-02-01",
    status: "PendingApproval",
    proposed_by: "USR-HR1",
    full_name: "Dr. Meera Iyer",
    email: "meera@niramio.team",
    phone: "9876543210",
  };

  const queries = [];
  const makeDb = (row) => ({
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("FROM hr_offers o")) return { rowCount: 1, rows: [row] };
      if (sql.includes("INSERT INTO hr_employees")) return { rowCount: 1, rows: [{ id: params[0], employee_code: params[1], staff_category: params[7] }] };
      if (sql.includes("INSERT INTO hr_onboarding_checklists")) return { rowCount: 1, rows: [{ id: params[0], item_key: params[2], item_label: params[3], is_completed: false }] };
      return { rowCount: 1, rows: [] };
    },
  });

  // Self-approval blocked
  const selfRes = await approveOfferAndHire(makeDb(offerRow), {
    offerId: "OFR-1",
    approverUserId: "USR-HR1",
    approverRole: "HR",
  });
  assert.equal(selfRes.ok, false);
  assert.equal(selfRes.code, "FORBIDDEN");

  // Already hired blocked
  const dupRes = await approveOfferAndHire(makeDb({ ...offerRow, status: "Approved" }), {
    offerId: "OFR-1",
    approverUserId: "USR-ADMIN",
    approverRole: "Admin",
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.code, "CONFLICT");

  // Approved peer hire creates unique employee + doctor onboarding checklist
  const hireRes = await approveOfferAndHire(makeDb(offerRow), {
    offerId: "OFR-1",
    approverUserId: "USR-ADMIN",
    approverRole: "Admin",
  });
  assert.equal(hireRes.ok, true);
  assert.ok(hireRes.data.employee.employee_code.startsWith("EMP-"));
  assert.equal(hireRes.data.checklist.length, 7); // 5 base + 2 doctor items
  assert.ok(queries.some((q) => q.sql.includes("INSERT INTO audit_logs") && q.params?.includes("hire_approved_employee_created")));
});

test("toggleOnboardingChecklistItem updates completion and promotes employee status when all done", async () => {
  const queries = [];
  const makeDb = (pending) => ({
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("UPDATE hr_onboarding_checklists")) {
        return {
          rowCount: 1,
          rows: [{ id: params[3], employeeId: params[2], itemKey: "id_verification", itemLabel: "Verify ID", isCompleted: params[0] }],
        };
      }
      if (sql.includes("SELECT COUNT(*)::int AS pending")) {
        return { rowCount: 1, rows: [{ pending }] };
      }
      if (sql.includes("UPDATE hr_employees SET status = 'Active'")) {
        return { rowCount: 1, rows: [{ status: "Active" }] };
      }
      if (sql.includes("UPDATE hr_employees SET status = 'Onboarding'")) {
        return { rowCount: 1, rows: [{ status: "Onboarding" }] };
      }
      return { rowCount: 1, rows: [] };
    },
  });

  const doneRes = await toggleOnboardingChecklistItem(makeDb(0), {
    employeeId: "EMP-1",
    itemId: "CHK-1",
    isCompleted: true,
    actorUserId: "USR-HR1",
    actorRole: "HR",
  });
  assert.equal(doneRes.ok, true);
  assert.equal(doneRes.data.item.isCompleted, true);
  assert.equal(doneRes.data.pendingCount, 0);
  assert.equal(doneRes.data.employeeStatus, "Active");
  assert.ok(queries.some((q) => q.sql.includes("INSERT INTO audit_logs") && q.params?.includes("onboarding_item_completed")));

  const reopenRes = await toggleOnboardingChecklistItem(makeDb(2), {
    employeeId: "EMP-1",
    itemId: "CHK-1",
    isCompleted: false,
    actorUserId: "USR-HR1",
    actorRole: "HR",
  });
  assert.equal(reopenRes.ok, true);
  assert.equal(reopenRes.data.item.isCompleted, false);
  assert.equal(reopenRes.data.employeeStatus, "Onboarding");
});

test("separateEmployee marks employee Separated, locks login, revokes sessions, and blocks repeat separation", async () => {
  const queries = [];
  const makeDb = (status) => ({
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("SELECT id, employee_code, user_id")) {
        return {
          rowCount: 1,
          rows: [{ id: "EMP-1", employee_code: "EMP-12345", user_id: "USR-99", email: "doc@niramio.team", full_name: "Dr. Test", status, branch_id: "BRN-001", department_id: 1 }],
        };
      }
      if (sql.includes("UPDATE hr_employees")) {
        return { rowCount: 1, rows: [{ id: "EMP-1", employeeCode: "EMP-12345", status: "Separated" }] };
      }
      return { rowCount: 1, rows: [] };
    },
  });

  const sepRes = await separateEmployee(makeDb("Active"), {
    employeeId: "EMP-1",
    reason: "Resigned after notice period",
    actorUserId: "USR-ADMIN",
    actorRole: "Admin",
  });
  assert.equal(sepRes.ok, true);
  assert.equal(sepRes.data.employee.status, "Separated");
  assert.equal(sepRes.data.loginLocked, true);
  assert.ok(queries.some((q) => q.sql.includes("UPDATE users") && q.sql.includes("status = 'Locked'")));
  assert.ok(queries.some((q) => q.sql.includes("UPDATE auth_sessions SET revoked_at = NOW()")));
  assert.ok(queries.some((q) => q.sql.includes("INSERT INTO audit_logs") && q.params?.includes("employee_separated")));

  const dupRes = await separateEmployee(makeDb("Separated"), {
    employeeId: "EMP-1",
    reason: "Duplicate attempt",
    actorUserId: "USR-ADMIN",
    actorRole: "Admin",
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.code, "CONFLICT");
});
