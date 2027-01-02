import crypto from "node:crypto";

const STANDARD_SHIFT_MINUTES = 480; // 8 hours
const MIN_REST_HOURS = 8;

function makeId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

async function logAudit(db, { requestId = null, actorUserId = "system", actorRole = "HR", branchId = null, entityId, action, metadata = {} }) {
  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, branch_id, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,$4,'hr_roster',$5,$6,$7::jsonb)`,
      [requestId, actorUserId, actorRole, branchId, entityId, action, JSON.stringify(metadata)],
    )
    .catch(() => {});
}

export function evaluateShiftWarnings(existingShifts, startsAt, endsAt, minRestHours = MIN_REST_HOURS) {
  const newStart = new Date(startsAt).getTime();
  const newEnd = new Date(endsAt).getTime();
  const minRestMs = minRestHours * 3600 * 1000;

  let collisionWarning = false;
  let restWarning = false;
  const details = [];

  for (const s of existingShifts) {
    if (s.status === "Cancelled") continue;
    const sStart = new Date(s.starts_at).getTime();
    const sEnd = new Date(s.ends_at).getTime();

    if (newStart < sEnd && newEnd > sStart) {
      collisionWarning = true;
      details.push(`Overlaps existing shift ${s.id} (${s.shift_type}).`);
      continue;
    }

    const gapBefore = newStart - sEnd;
    const gapAfter = sStart - newEnd;
    if ((gapBefore >= 0 && gapBefore < minRestMs) || (gapAfter >= 0 && gapAfter < minRestMs)) {
      restWarning = true;
      details.push(`Less than ${minRestHours}h rest gap with shift ${s.id}.`);
    }
  }

  return { collisionWarning, restWarning, warningDetails: details.join(" ") || null };
}

export async function createShiftRoster(db, {
  employeeId,
  branchId = "BRN-001",
  departmentId = null,
  locationName = null,
  roleCode,
  shiftType = "Morning",
  startsAt,
  endsAt,
  managerOverride = false,
  actorUserId = "system",
  actorRole = "HR",
  requestId = null,
}) {
  if (!employeeId || !roleCode || !startsAt || !endsAt) {
    return { ok: false, code: "VALIDATION_ERROR", error: "employeeId, roleCode, startsAt, and endsAt are required." };
  }
  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    return { ok: false, code: "VALIDATION_ERROR", error: "endsAt must be after startsAt." };
  }

  const existing = await db.query(
    `SELECT id, shift_type, starts_at, ends_at, status FROM hr_shift_rosters
     WHERE employee_id = $1 AND status <> 'Cancelled'`,
    [employeeId],
  );

  const warnings = evaluateShiftWarnings(existing.rows, startsAt, endsAt);
  if ((warnings.collisionWarning || warnings.restWarning) && !managerOverride) {
    return {
      ok: false,
      code: "CONFLICT",
      error: warnings.warningDetails || "Shift collision or rest-rule violation requires manager override.",
      warnings,
    };
  }

  const id = makeId("RST");
  const inserted = await db.query(
    `INSERT INTO hr_shift_rosters (
       id, employee_id, branch_id, department_id, location_name, role_code, shift_type,
       starts_at, ends_at, collision_warning, rest_warning, warning_details,
       manager_override_by, status, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Scheduled',$14)
     RETURNING id, employee_id AS "employeeId", branch_id AS "branchId", department_id AS "departmentId",
               location_name AS "locationName", role_code AS "roleCode", shift_type AS "shiftType",
               starts_at AS "startsAt", ends_at AS "endsAt", collision_warning AS "collisionWarning",
               rest_warning AS "restWarning", warning_details AS "warningDetails",
               manager_override_by AS "managerOverrideBy", status`,
    [
      id,
      employeeId,
      branchId,
      departmentId,
      locationName,
      roleCode,
      shiftType,
      startsAt,
      endsAt,
      warnings.collisionWarning,
      warnings.restWarning,
      warnings.warningDetails,
      warnings.collisionWarning || warnings.restWarning ? actorUserId : null,
      actorUserId,
    ],
  );

  await logAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    branchId,
    entityId: id,
    action: "shift_roster_created",
    metadata: { employeeId, shiftType, ...warnings, managerOverride: Boolean(managerOverride) },
  });

  return { ok: true, data: { roster: inserted.rows[0], warnings } };
}

/**
 * Publishes roster availability to D2 (Doctor) / D3 (Nurse & OT) EXACTLY ONCE
 * using deterministic idempotency key in outbox_events.
 */
export async function publishRosterAvailability(db, { rosterId, actorUserId = "system", actorRole = "HR", requestId = null }) {
  const found = await db.query(
    `SELECT id, employee_id, branch_id, department_id, location_name, role_code, shift_type,
            starts_at, ends_at, status, published_event_key
     FROM hr_shift_rosters WHERE id = $1 LIMIT 1`,
    [rosterId],
  );
  if (found.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Roster not found." };
  const r = found.rows[0];
  if (r.status === "Cancelled") return { ok: false, code: "CONFLICT", error: "Cannot publish a cancelled shift." };

  const targetDomain = ["Doctor", "Surgeon", "Anesthesiologist"].includes(r.role_code) ? "D2" : "D3";
  const eventKey = r.published_event_key || `ROSTER_PUB_${r.id}_${r.employee_id}`;
  const alreadyPublished = Boolean(r.published_event_key);

  if (!alreadyPublished) {
    await db.query(
      `UPDATE hr_shift_rosters SET status = 'Published', published_event_key = $1, updated_at = NOW() WHERE id = $2`,
      [eventKey, r.id],
    );
    await db
      .query(
        `INSERT INTO outbox_events (id, event_type, version, source_domain, entity_id, payload, status)
         VALUES ($1, 'hr.roster.published', '1.0', 'D1', $2, $3::jsonb, 'Pending')
         ON CONFLICT DO NOTHING`,
        [
          eventKey,
          r.id,
          JSON.stringify({
            targetDomain,
            rosterId: r.id,
            employeeId: r.employee_id,
            branchId: r.branch_id,
            locationName: r.location_name,
            roleCode: r.role_code,
            shiftType: r.shift_type,
            startsAt: r.starts_at,
            endsAt: r.ends_at,
          }),
        ],
      )
      .catch(() => {});

    await logAudit(db, {
      requestId,
      actorUserId,
      actorRole,
      branchId: r.branch_id,
      entityId: r.id,
      action: "roster_published",
      metadata: { targetDomain, eventKey },
    });
  }

  return { ok: true, data: { rosterId: r.id, targetDomain, eventKey, alreadyPublished } };
}

export async function recordAttendance(db, {
  employeeId,
  rosterId = null,
  workDate,
  clockIn,
  clockOut = null,
  status = "Present",
  actorUserId = "system",
  actorRole = "HR",
}) {
  if (!employeeId || !workDate || !clockIn) {
    return { ok: false, code: "VALIDATION_ERROR", error: "employeeId, workDate, and clockIn are required." };
  }
  let totalMinutes = 0;
  let overtimeMinutes = 0;
  if (clockOut) {
    const diff = Math.max(0, Math.round((new Date(clockOut).getTime() - new Date(clockIn).getTime()) / 60000));
    totalMinutes = diff;
    overtimeMinutes = Math.max(0, diff - STANDARD_SHIFT_MINUTES);
  }
  const id = makeId("ATT");
  const inserted = await db.query(
    `INSERT INTO hr_attendance_logs (
       id, employee_id, roster_id, work_date, clock_in, clock_out, total_minutes, overtime_minutes, status, recorded_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING id, employee_id AS "employeeId", roster_id AS "rosterId", work_date AS "workDate",
               clock_in AS "clockIn", clock_out AS "clockOut", total_minutes AS "totalMinutes",
               overtime_minutes AS "overtimeMinutes", status`,
    [id, employeeId, rosterId || null, workDate, clockIn, clockOut || null, totalMinutes, overtimeMinutes, status, actorUserId],
  );
  await logAudit(db, {
    actorUserId,
    actorRole,
    entityId: id,
    action: "attendance_recorded",
    metadata: { employeeId, workDate, totalMinutes, overtimeMinutes },
  });
  return { ok: true, data: inserted.rows[0] };
}

export async function requestShiftSwap(db, {
  rosterId,
  requesterEmployeeId,
  targetEmployeeId,
  reason = "",
  actorUserId = "system",
}) {
  if (!rosterId || !requesterEmployeeId || !targetEmployeeId) {
    return { ok: false, code: "VALIDATION_ERROR", error: "rosterId, requesterEmployeeId, and targetEmployeeId are required." };
  }
  if (requesterEmployeeId === targetEmployeeId) {
    return { ok: false, code: "VALIDATION_ERROR", error: "Cannot swap a shift with the same employee." };
  }
  const id = makeId("SWP");
  const inserted = await db.query(
    `INSERT INTO hr_shift_swaps (id, roster_id, requester_employee_id, target_employee_id, reason, status, requested_by)
     VALUES ($1,$2,$3,$4,$5,'Pending',$6)
     RETURNING id, roster_id AS "rosterId", requester_employee_id AS "requesterEmployeeId",
               target_employee_id AS "targetEmployeeId", reason, status`,
    [id, rosterId, requesterEmployeeId, targetEmployeeId, String(reason || ""), actorUserId],
  );
  return { ok: true, data: inserted.rows[0] };
}

export async function approveShiftSwap(db, {
  swapId,
  approverUserId,
  approverRole,
  decision = "Approved",
  requestId = null,
}) {
  if (!["Approved", "Rejected"].includes(decision)) {
    return { ok: false, code: "VALIDATION_ERROR", error: "decision must be Approved or Rejected." };
  }
  const found = await db.query(
    `SELECT s.*, r.starts_at, r.ends_at, r.branch_id
     FROM hr_shift_swaps s
     JOIN hr_shift_rosters r ON r.id = s.roster_id
     WHERE s.id = $1 LIMIT 1`,
    [swapId],
  );
  if (found.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Swap request not found." };
  const swap = found.rows[0];
  if (swap.requested_by === approverUserId) {
    return { ok: false, code: "FORBIDDEN", error: "Self-approval of shift swaps is prohibited." };
  }

  if (decision === "Approved") {
    const targetShifts = await db.query(
      `SELECT id, shift_type, starts_at, ends_at, status FROM hr_shift_rosters
       WHERE employee_id = $1 AND status <> 'Cancelled'`,
      [swap.target_employee_id],
    );
    const warnings = evaluateShiftWarnings(targetShifts.rows, swap.starts_at, swap.ends_at);
    if (warnings.collisionWarning) {
      return { ok: false, code: "CONFLICT", error: `Target employee has shift collision: ${warnings.warningDetails}` };
    }
    await db.query(
      `UPDATE hr_shift_rosters SET employee_id = $1, updated_at = NOW() WHERE id = $2`,
      [swap.target_employee_id, swap.roster_id],
    );
  }

  const updated = await db.query(
    `UPDATE hr_shift_swaps SET status = $1, approved_by = $2, approved_at = NOW() WHERE id = $3
     RETURNING id, roster_id AS "rosterId", target_employee_id AS "targetEmployeeId", status, approved_by AS "approvedBy"`,
    [decision, approverUserId, swapId],
  );

  await logAudit(db, {
    requestId,
    actorUserId: approverUserId,
    actorRole: approverRole,
    branchId: swap.branch_id,
    entityId: swapId,
    action: `shift_swap_${decision.toLowerCase()}`,
    metadata: { rosterId: swap.roster_id, targetEmployeeId: swap.target_employee_id },
  });

  return { ok: true, data: updated.rows[0] };
}
