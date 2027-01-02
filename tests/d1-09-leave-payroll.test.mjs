import test from "node:test";
import assert from "node:assert/strict";

import {
  submitLeaveRequest,
  approveLeaveRequest,
  approveAttendanceCorrection,
  generateVersionedPayrollInput,
} from "../server/core/leave-payroll-service.mjs";

test("submitLeaveRequest rejects overlapping dates and insufficient balance", async () => {
  const overlapDb = {
    async query(sql) {
      if (sql.includes("FROM hr_leave_requests")) {
        return { rowCount: 1, rows: [{ id: "LVR-OLD", start_date: "2027-01-10", end_date: "2027-01-12", status: "Approved" }] };
      }
      return { rowCount: 0, rows: [] };
    },
  };

  const overlapRes = await submitLeaveRequest(overlapDb, {
    employeeId: "EMP-1",
    leaveType: "Annual",
    startDate: "2027-01-11",
    endDate: "2027-01-13",
  });
  assert.equal(overlapRes.ok, false);
  assert.equal(overlapRes.code, "CONFLICT");

  const lowBalDb = {
    async query(sql) {
      if (sql.includes("FROM hr_leave_requests")) return { rowCount: 0, rows: [] };
      if (sql.includes("SELECT allocated_days, used_days")) return { rowCount: 1, rows: [{ allocated_days: 5, used_days: 4 }] };
      return { rowCount: 1, rows: [] };
    },
  };

  const balRes = await submitLeaveRequest(lowBalDb, {
    employeeId: "EMP-1",
    leaveType: "Casual",
    startDate: "2027-01-15",
    endDate: "2027-01-17",
  });
  assert.equal(balRes.ok, false);
  assert.equal(balRes.code, "CONFLICT");
});

test("approveLeaveRequest blocks self-approval, deducts balance, and cancels overlapping rosters", async () => {
  const queries = [];
  const db = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("SELECT * FROM hr_leave_requests")) {
        return {
          rowCount: 1,
          rows: [{ id: "LVR-1", employee_id: "EMP-1", leave_type: "Annual", start_date: "2027-01-11", end_date: "2027-01-12", days: 2, status: "Pending", requested_by: "USR-1" }],
        };
      }
      if (sql.includes("UPDATE hr_shift_rosters")) return { rowCount: 2, rows: [] };
      if (sql.includes("UPDATE hr_leave_requests")) return { rowCount: 1, rows: [{ id: "LVR-1", status: "Approved" }] };
      return { rowCount: 1, rows: [] };
    },
  };

  const selfRes = await approveLeaveRequest(db, { leaveRequestId: "LVR-1", approverUserId: "USR-1", approverRole: "HR" });
  assert.equal(selfRes.ok, false);
  assert.equal(selfRes.code, "FORBIDDEN");

  const okRes = await approveLeaveRequest(db, { leaveRequestId: "LVR-1", approverUserId: "USR-MGR", approverRole: "Admin" });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data.affectedRosters, 2);
  assert.ok(queries.some((q) => q.sql.includes("UPDATE hr_leave_balances")));
});

test("approveAttendanceCorrection blocks self-approval and updates attendance overtime", async () => {
  const queries = [];
  const db = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("SELECT * FROM hr_attendance_corrections")) {
        return {
          rowCount: 1,
          rows: [{ id: "ACR-1", attendance_id: "ATT-1", employee_id: "EMP-1", corrected_clock_in: "2027-01-04T08:00:00Z", corrected_clock_out: "2027-01-04T18:00:00Z", requested_by: "USR-1" }],
        };
      }
      if (sql.includes("UPDATE hr_attendance_corrections")) return { rowCount: 1, rows: [{ id: "ACR-1", status: "Approved" }] };
      return { rowCount: 1, rows: [] };
    },
  };

  const selfRes = await approveAttendanceCorrection(db, { correctionId: "ACR-1", approverUserId: "USR-1", approverRole: "HR" });
  assert.equal(selfRes.ok, false);
  assert.equal(selfRes.code, "FORBIDDEN");

  const okRes = await approveAttendanceCorrection(db, { correctionId: "ACR-1", approverUserId: "USR-2", approverRole: "Admin" });
  assert.equal(okRes.ok, true);
  const attUpdate = queries.find((q) => q.sql.includes("UPDATE hr_attendance_logs"));
  assert.ok(attUpdate);
  assert.equal(attUpdate.params[2], 600); // 10h
  assert.equal(attUpdate.params[3], 120); // 2h OT
});

test("generateVersionedPayrollInput increments version, deactivates previous, and computes net pay", async () => {
  const queries = [];
  const db = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("FROM hr_salary_structures")) {
        return { rowCount: 1, rows: [{ base_salary_cents: 6000000, allowances_cents: 500000, deductions_cents: 300000 }] };
      }
      if (sql.includes("SUM(overtime_minutes)")) {
        return { rowCount: 1, rows: [{ ot_min: 120 }] };
      }
      if (sql.includes("MAX(version)")) {
        return { rowCount: 1, rows: [{ max_ver: 2 }] };
      }
      if (sql.includes("INSERT INTO hr_payroll_inputs")) {
        return { rowCount: 1, rows: [{ id: params[0], version: params[3], netPayCents: params[11], isActive: true }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };

  const res = await generateVersionedPayrollInput(db, {
    employeeId: "EMP-1",
    payPeriod: "2027-01",
    unpaidLeaveDays: 1,
    actorUserId: "USR-HR",
  });
  assert.equal(res.ok, true);
  assert.equal(res.data.version, 3);
  assert.ok(res.data.netPayCents > 0);
  assert.ok(queries.some((q) => q.sql.includes("SET is_active = FALSE")));
});
