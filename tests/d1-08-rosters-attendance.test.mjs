import test from "node:test";
import assert from "node:assert/strict";

import {
  evaluateShiftWarnings,
  createShiftRoster,
  publishRosterAvailability,
  recordAttendance,
  approveShiftSwap,
} from "../server/core/roster-service.mjs";

test("evaluateShiftWarnings detects overlapping collisions and short rest gaps (<8h)", () => {
  const existing = [
    { id: "RST-1", shift_type: "Morning", starts_at: "2027-01-04T08:00:00Z", ends_at: "2027-01-04T16:00:00Z", status: "Scheduled" },
  ];

  const overlap = evaluateShiftWarnings(existing, "2027-01-04T14:00:00Z", "2027-01-04T22:00:00Z");
  assert.equal(overlap.collisionWarning, true);

  const restGap = evaluateShiftWarnings(existing, "2027-01-04T20:00:00Z", "2027-01-05T04:00:00Z");
  assert.equal(restGap.collisionWarning, false);
  assert.equal(restGap.restWarning, true);

  const clean = evaluateShiftWarnings(existing, "2027-01-05T08:00:00Z", "2027-01-05T16:00:00Z");
  assert.equal(clean.collisionWarning, false);
  assert.equal(clean.restWarning, false);
});

test("createShiftRoster blocks collision without override and permits with managerOverride", async () => {
  const db = {
    async query(sql, params) {
      if (sql.includes("SELECT id, shift_type")) {
        return { rowCount: 1, rows: [{ id: "RST-1", shift_type: "Morning", starts_at: "2027-01-04T08:00:00Z", ends_at: "2027-01-04T16:00:00Z", status: "Scheduled" }] };
      }
      if (sql.includes("INSERT INTO hr_shift_rosters")) {
        return { rowCount: 1, rows: [{ id: params[0], employeeId: params[1], managerOverrideBy: params[12], status: "Scheduled" }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };

  const blocked = await createShiftRoster(db, {
    employeeId: "EMP-1",
    roleCode: "Doctor",
    startsAt: "2027-01-04T12:00:00Z",
    endsAt: "2027-01-04T20:00:00Z",
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "CONFLICT");

  const overridden = await createShiftRoster(db, {
    employeeId: "EMP-1",
    roleCode: "Doctor",
    startsAt: "2027-01-04T12:00:00Z",
    endsAt: "2027-01-04T20:00:00Z",
    managerOverride: true,
    actorUserId: "USR-MGR",
  });
  assert.equal(overridden.ok, true);
  assert.equal(overridden.data.roster.managerOverrideBy, "USR-MGR");
});

test("publishRosterAvailability emits idempotent D2/D3 outbox event once", async () => {
  const first = await publishRosterAvailability(
    {
      async query(sql) {
        if (sql.includes("SELECT id, employee_id")) {
          return { rowCount: 1, rows: [{ id: "RST-10", employee_id: "EMP-1", branch_id: "BRN-001", role_code: "Doctor", shift_type: "Morning", status: "Scheduled", published_event_key: null }] };
        }
        return { rowCount: 1, rows: [] };
      },
    },
    { rosterId: "RST-10" },
  );
  assert.equal(first.ok, true);
  assert.equal(first.data.targetDomain, "D2");
  assert.equal(first.data.alreadyPublished, false);

  const second = await publishRosterAvailability(
    {
      async query() {
        return { rowCount: 1, rows: [{ id: "RST-10", employee_id: "EMP-1", branch_id: "BRN-001", role_code: "Doctor", shift_type: "Morning", status: "Published", published_event_key: "ROSTER_PUB_RST-10_EMP-1" }] };
      },
    },
    { rosterId: "RST-10" },
  );
  assert.equal(second.ok, true);
  assert.equal(second.data.alreadyPublished, true);
});

test("recordAttendance computes overtime minutes and approveShiftSwap blocks self-approval", async () => {
  const att = await recordAttendance(
    {
      async query(sql, params) {
        if (sql.includes("INSERT INTO hr_attendance_logs")) {
          return { rowCount: 1, rows: [{ id: params[0], totalMinutes: params[6], overtimeMinutes: params[7] }] };
        }
        return { rowCount: 1, rows: [] };
      },
    },
    {
      employeeId: "EMP-1",
      workDate: "2027-01-04",
      clockIn: "2027-01-04T08:00:00Z",
      clockOut: "2027-01-04T17:30:00Z", // 570 min -> 90m OT
    },
  );
  assert.equal(att.ok, true);
  assert.equal(att.data.totalMinutes, 570);
  assert.equal(att.data.overtimeMinutes, 90);

  const selfSwap = await approveShiftSwap(
    {
      async query() {
        return { rowCount: 1, rows: [{ id: "SWP-1", roster_id: "RST-1", requested_by: "USR-1", target_employee_id: "EMP-2", starts_at: "2027-01-04T08:00:00Z", ends_at: "2027-01-04T16:00:00Z", branch_id: "BRN-001" }] };
      },
    },
    { swapId: "SWP-1", approverUserId: "USR-1", approverRole: "HR" },
  );
  assert.equal(selfSwap.ok, false);
  assert.equal(selfSwap.code, "FORBIDDEN");
});
