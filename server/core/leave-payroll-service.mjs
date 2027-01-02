import crypto from "node:crypto";

const STANDARD_SHIFT_MINUTES = 480;
const DEFAULT_LEAVE_ALLOCATIONS = {
  Annual: 18,
  Sick: 10,
  Casual: 7,
  Emergency: 3,
};

function makeId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function calcDaysInclusive(startDate, endDate) {
  const s = new Date(`${String(startDate).slice(0, 10)}T00:00:00Z`).getTime();
  const e = new Date(`${String(endDate).slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.round((e - s) / 86400000) + 1;
}

async function logAudit(db, { requestId = null, actorUserId = "system", actorRole = "HR", entityId, action, metadata = {} }) {
  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,'hr_leave_payroll',$4,$5,$6::jsonb)`,
      [requestId, actorUserId, actorRole, entityId, action, JSON.stringify(metadata)],
    )
    .catch(() => {});
}

export async function getOrInitLeaveBalances(db, { employeeId, year = new Date().getUTCFullYear() }) {
  for (const [leaveType, allocated] of Object.entries(DEFAULT_LEAVE_ALLOCATIONS)) {
    await db.query(
      `INSERT INTO hr_leave_balances (id, employee_id, leave_type, year, allocated_days, used_days)
       VALUES ($1,$2,$3,$4,$5,0)
       ON CONFLICT (employee_id, leave_type, year) DO NOTHING`,
      [makeId("LVB"), employeeId, leaveType, year, allocated],
    );
  }
  const rows = await db.query(
    `SELECT id, employee_id AS "employeeId", leave_type AS "leaveType", year,
            allocated_days::float AS "allocatedDays", used_days::float AS "usedDays",
            (allocated_days - used_days)::float AS "remainingDays"
     FROM hr_leave_balances
     WHERE employee_id = $1 AND year = $2
     ORDER BY leave_type ASC`,
    [employeeId, year],
  );
  return { ok: true, data: { balances: rows.rows } };
}

export async function submitLeaveRequest(db, {
  employeeId,
  leaveType = "Annual",
  startDate,
  endDate,
  reason = "",
  actorUserId = "system",
  actorRole = "HR",
  requestId = null,
}) {
  if (!employeeId || !startDate || !endDate) {
    return { ok: false, code: "VALIDATION_ERROR", error: "employeeId, startDate, and endDate are required." };
  }
  const days = calcDaysInclusive(startDate, endDate);
  if (days <= 0) {
    return { ok: false, code: "VALIDATION_ERROR", error: "endDate must be on or after startDate." };
  }

  // Check overlapping pending/approved leave conflict
  const conflictRes = await db.query(
    `SELECT id, start_date, end_date, status FROM hr_leave_requests
     WHERE employee_id = $1
       AND status IN ('Pending', 'Approved')
       AND start_date <= $3 AND end_date >= $2
     LIMIT 1`,
    [employeeId, startDate, endDate],
  );
  if (conflictRes.rowCount > 0) {
    return {
      ok: false,
      code: "CONFLICT",
      error: `Overlapping leave request ${conflictRes.rows[0].id} already exists for these dates.`,
    };
  }

  const year = Number(String(startDate).slice(0, 4)) || new Date().getUTCFullYear();
  await getOrInitLeaveBalances(db, { employeeId, year });
  const balRes = await db.query(
    `SELECT allocated_days, used_days FROM hr_leave_balances
     WHERE employee_id = $1 AND leave_type = $2 AND year = $3 LIMIT 1`,
    [employeeId, leaveType, year],
  );
  const remaining = balRes.rowCount > 0 ? Number(balRes.rows[0].allocated_days) - Number(balRes.rows[0].used_days) : 0;
  if (days > remaining) {
    return {
      ok: false,
      code: "CONFLICT",
      error: `Insufficient ${leaveType} leave balance (${remaining} day(s) remaining, ${days} requested).`,
    };
  }

  const id = makeId("LVR");
  const inserted = await db.query(
    `INSERT INTO hr_leave_requests (
       id, employee_id, leave_type, start_date, end_date, days, reason, status, requested_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,'Pending',$8)
     RETURNING id, employee_id AS "employeeId", leave_type AS "leaveType",
               start_date AS "startDate", end_date AS "endDate", days::float AS days,
               reason, status, requested_by AS "requestedBy"`,
    [id, employeeId, leaveType, startDate, endDate, days, String(reason || ""), actorUserId],
  );

  await logAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: id,
    action: "leave_requested",
    metadata: { employeeId, leaveType, startDate, endDate, days },
  });

  return { ok: true, data: inserted.rows[0] };
}

export async function approveLeaveRequest(db, {
  leaveRequestId,
  decision = "Approved",
  approverUserId,
  approverRole,
  requestId = null,
}) {
  if (!["Approved", "Rejected"].includes(decision)) {
    return { ok: false, code: "VALIDATION_ERROR", error: "decision must be Approved or Rejected." };
  }
  const found = await db.query(
    `SELECT * FROM hr_leave_requests WHERE id = $1 LIMIT 1`,
    [leaveRequestId],
  );
  if (found.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Leave request not found." };
  const lv = found.rows[0];
  if (lv.requested_by === approverUserId) {
    return { ok: false, code: "FORBIDDEN", error: "Self-approval of leave requests is prohibited." };
  }
  if (lv.status !== "Pending") {
    return { ok: false, code: "CONFLICT", error: `Leave request is already ${lv.status}.` };
  }

  let affectedRosters = 0;
  if (decision === "Approved") {
    const year = Number(String(lv.start_date).slice(0, 4)) || new Date().getUTCFullYear();
    await db.query(
      `UPDATE hr_leave_balances
       SET used_days = used_days + $1, updated_at = NOW()
       WHERE employee_id = $2 AND leave_type = $3 AND year = $4`,
      [lv.days, lv.employee_id, lv.leave_type, year],
    );

    const rosterCancel = await db.query(
      `UPDATE hr_shift_rosters
       SET status = 'Cancelled', warning_details = COALESCE(warning_details || ' ', '') || 'Cancelled due to approved leave ' || $1, updated_at = NOW()
       WHERE employee_id = $2
         AND status IN ('Scheduled', 'Published')
         AND starts_at::date >= $3::date AND starts_at::date <= $4::date`,
      [leaveRequestId, lv.employee_id, lv.start_date, lv.end_date],
    );
    affectedRosters = rosterCancel.rowCount || 0;
  }

  const updated = await db.query(
    `UPDATE hr_leave_requests
     SET status = $1, approved_by = $2, approved_at = NOW(), updated_at = NOW()
     WHERE id = $3
     RETURNING id, employee_id AS "employeeId", leave_type AS "leaveType",
               start_date AS "startDate", end_date AS "endDate", days::float AS days,
               status, approved_by AS "approvedBy"`,
    [decision, approverUserId, leaveRequestId],
  );

  await logAudit(db, {
    requestId,
    actorUserId: approverUserId,
    actorRole: approverRole,
    entityId: leaveRequestId,
    action: `leave_${decision.toLowerCase()}`,
    metadata: { employeeId: lv.employee_id, days: lv.days, affectedRosters },
  });

  return { ok: true, data: { request: updated.rows[0], affectedRosters } };
}

export async function submitAttendanceCorrection(db, {
  attendanceId,
  employeeId,
  correctedClockIn,
  correctedClockOut = null,
  reason,
  actorUserId = "system",
}) {
  if (!attendanceId || !employeeId || !correctedClockIn || !String(reason || "").trim()) {
    return { ok: false, code: "VALIDATION_ERROR", error: "attendanceId, employeeId, correctedClockIn, and reason are required." };
  }
  const id = makeId("ACR");
  const inserted = await db.query(
    `INSERT INTO hr_attendance_corrections (
       id, attendance_id, employee_id, corrected_clock_in, corrected_clock_out, reason, status, requested_by
     ) VALUES ($1,$2,$3,$4,$5,$6,'Pending',$7)
     RETURNING id, attendance_id AS "attendanceId", employee_id AS "employeeId",
               corrected_clock_in AS "correctedClockIn", corrected_clock_out AS "correctedClockOut",
               reason, status, requested_by AS "requestedBy"`,
    [id, attendanceId, employeeId, correctedClockIn, correctedClockOut || null, String(reason).trim(), actorUserId],
  );
  return { ok: true, data: inserted.rows[0] };
}

export async function approveAttendanceCorrection(db, {
  correctionId,
  decision = "Approved",
  approverUserId,
  approverRole,
  requestId = null,
}) {
  const found = await db.query(`SELECT * FROM hr_attendance_corrections WHERE id = $1 LIMIT 1`, [correctionId]);
  if (found.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Correction request not found." };
  const corr = found.rows[0];
  if (corr.requested_by === approverUserId) {
    return { ok: false, code: "FORBIDDEN", error: "Self-approval of attendance corrections is prohibited." };
  }

  if (decision === "Approved") {
    let totalMinutes = 0;
    let overtimeMinutes = 0;
    if (corr.corrected_clock_out) {
      totalMinutes = Math.max(0, Math.round((new Date(corr.corrected_clock_out).getTime() - new Date(corr.corrected_clock_in).getTime()) / 60000));
      overtimeMinutes = Math.max(0, totalMinutes - STANDARD_SHIFT_MINUTES);
    }
    await db.query(
      `UPDATE hr_attendance_logs
       SET clock_in = $1, clock_out = $2, total_minutes = $3, overtime_minutes = $4, updated_at = NOW()
       WHERE id = $5`,
      [corr.corrected_clock_in, corr.corrected_clock_out, totalMinutes, overtimeMinutes, corr.attendance_id],
    );
  }

  const updated = await db.query(
    `UPDATE hr_attendance_corrections
     SET status = $1, approved_by = $2, approved_at = NOW()
     WHERE id = $3
     RETURNING id, attendance_id AS "attendanceId", status, approved_by AS "approvedBy"`,
    [decision, approverUserId, correctionId],
  );

  await logAudit(db, {
    requestId,
    actorUserId: approverUserId,
    actorRole: approverRole,
    entityId: correctionId,
    action: `attendance_correction_${decision.toLowerCase()}`,
    metadata: { attendanceId: corr.attendance_id, employeeId: corr.employee_id },
  });

  return { ok: true, data: updated.rows[0] };
}

export async function upsertSalaryStructure(db, {
  employeeId,
  baseSalaryCents,
  allowancesCents = 0,
  deductionsCents = 0,
  effectiveFrom,
  actorUserId = "system",
  actorRole = "HR",
  requestId = null,
}) {
  if (!employeeId || !effectiveFrom) {
    return { ok: false, code: "VALIDATION_ERROR", error: "employeeId and effectiveFrom are required." };
  }
  const vRes = await db.query(
    `SELECT COALESCE(MAX(version), 0)::int AS max_ver FROM hr_salary_structures WHERE employee_id = $1`,
    [employeeId],
  );
  const nextVer = (vRes.rows[0]?.max_ver ?? 0) + 1;

  await db.query(`UPDATE hr_salary_structures SET is_active = FALSE WHERE employee_id = $1 AND is_active = TRUE`, [employeeId]);

  const id = makeId("SAL");
  const inserted = await db.query(
    `INSERT INTO hr_salary_structures (
       id, employee_id, version, base_salary_cents, allowances_cents, deductions_cents,
       effective_from, is_active, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8)
     RETURNING id, employee_id AS "employeeId", version, base_salary_cents AS "baseSalaryCents",
               allowances_cents AS "allowancesCents", deductions_cents AS "deductionsCents",
               effective_from AS "effectiveFrom", is_active AS "isActive"`,
    [
      id,
      employeeId,
      nextVer,
      Math.max(0, Math.round(Number(baseSalaryCents) || 0)),
      Math.max(0, Math.round(Number(allowancesCents) || 0)),
      Math.max(0, Math.round(Number(deductionsCents) || 0)),
      effectiveFrom,
      actorUserId,
    ],
  );

  await logAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: id,
    action: "salary_structure_versioned",
    metadata: { employeeId, version: nextVer },
  });

  return { ok: true, data: inserted.rows[0] };
}

export async function generateVersionedPayrollInput(db, {
  employeeId,
  payPeriod,
  unpaidLeaveDays = 0,
  actorUserId = "system",
  actorRole = "HR",
  requestId = null,
}) {
  if (!employeeId || !/^\d{4}-\d{2}$/.test(String(payPeriod || ""))) {
    return { ok: false, code: "VALIDATION_ERROR", error: "employeeId and payPeriod (YYYY-MM) are required." };
  }

  const salRes = await db.query(
    `SELECT * FROM hr_salary_structures WHERE employee_id = $1 AND is_active = TRUE ORDER BY version DESC LIMIT 1`,
    [employeeId],
  );
  if (salRes.rowCount === 0) {
    return { ok: false, code: "NOT_FOUND", error: "No active salary structure found for this employee." };
  }
  const sal = salRes.rows[0];
  const baseCents = Number(sal.base_salary_cents) || 0;
  const allowancesCents = Number(sal.allowances_cents) || 0;
  const deductionsCents = Number(sal.deductions_cents) || 0;

  const attRes = await db.query(
    `SELECT COALESCE(SUM(overtime_minutes), 0)::int AS ot_min
     FROM hr_attendance_logs
     WHERE employee_id = $1 AND TO_CHAR(work_date, 'YYYY-MM') = $2`,
    [employeeId, payPeriod],
  );
  const overtimeMinutes = Number(attRes.rows[0]?.ot_min) || 0;
  const hourlyRateCents = Math.round(baseCents / (26 * 8));
  const overtimePayCents = Math.round((overtimeMinutes / 60) * hourlyRateCents * 1.5);

  const unpaidDays = Math.max(0, Number(unpaidLeaveDays) || 0);
  const unpaidDeductionCents = Math.round((baseCents / 30) * unpaidDays);
  const netPayCents = Math.max(0, baseCents + allowancesCents + overtimePayCents - deductionsCents - unpaidDeductionCents);

  const vRes = await db.query(
    `SELECT COALESCE(MAX(version), 0)::int AS max_ver FROM hr_payroll_inputs WHERE employee_id = $1 AND pay_period = $2`,
    [employeeId, payPeriod],
  );
  const nextVer = (vRes.rows[0]?.max_ver ?? 0) + 1;

  await db.query(
    `UPDATE hr_payroll_inputs SET is_active = FALSE WHERE employee_id = $1 AND pay_period = $2 AND is_active = TRUE`,
    [employeeId, payPeriod],
  );

  const id = makeId("PRI");
  const inserted = await db.query(
    `INSERT INTO hr_payroll_inputs (
       id, employee_id, pay_period, version, base_salary_cents, overtime_minutes, overtime_pay_cents,
       unpaid_leave_days, unpaid_leave_deduction_cents, allowances_cents, deductions_cents,
       net_pay_cents, is_active, status, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,'Draft',$13)
     RETURNING id, employee_id AS "employeeId", pay_period AS "payPeriod", version,
               base_salary_cents AS "baseSalaryCents", overtime_minutes AS "overtimeMinutes",
               overtime_pay_cents AS "overtimePayCents", unpaid_leave_days::float AS "unpaidLeaveDays",
               unpaid_leave_deduction_cents AS "unpaidLeaveDeductionCents",
               allowances_cents AS "allowancesCents", deductions_cents AS "deductionsCents",
               net_pay_cents AS "netPayCents", is_active AS "isActive", status`,
    [
      id,
      employeeId,
      payPeriod,
      nextVer,
      baseCents,
      overtimeMinutes,
      overtimePayCents,
      unpaidDays,
      unpaidDeductionCents,
      allowancesCents,
      deductionsCents,
      netPayCents,
      actorUserId,
    ],
  );

  await logAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: id,
    action: "payroll_input_versioned",
    metadata: { employeeId, payPeriod, version: nextVer, netPayCents },
  });

  return { ok: true, data: inserted.rows[0] };
}
