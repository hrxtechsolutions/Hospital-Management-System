import crypto from "node:crypto";
import { hashPasswordScrypt } from "./auth.mjs";
import { revokeAllUserSessions, recordAuthAudit } from "./session-service.mjs";

const DOCTOR_ROLES = new Set(["Doctor", "Surgeon", "Anesthesiologist"]);

/**
 * Atomically provisions a new staff candidate across:
 *   users (salted scrypt) -> staff_profiles -> staff_assignments -> doctors (if clinical doctor role)
 */
export async function createStaffCandidate(
  db,
  {
    name,
    email,
    password,
    role,
    branchId = "BRN-001",
    departmentId = null,
    locationName = null,
    shiftLabel = "General",
    designation = null,
    specialty = "General Medicine",
    days = "Mon-Sat",
    startTime = "09:00",
    endTime = "17:00",
    actorUserId = "system",
    actorRole = "Admin",
    requestId = null,
  },
) {
  const cleanName = String(name || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanRole = String(role || "").trim();
  const plainPassword = String(password || "");

  if (!cleanName || !cleanEmail || !cleanRole || plainPassword.length < 8) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "name, email, role, and password (min 8 chars) are required.",
    };
  }

  const suffix = crypto.randomInt(1000, 9999);
  const tag = crypto.randomBytes(2).toString("hex").toUpperCase();
  const userId = `USR-${tag}${suffix}`;
  const staffId = `STF-${tag}${suffix}`;
  const asnId = `ASN-${tag}${suffix}`;
  const empCode = `EMP-${tag}${suffix}`;
  const passwordHash = hashPasswordScrypt(plainPassword);

  const client = typeof db.connect === "function" ? await db.connect() : db;
  const managedTx = typeof db.connect === "function";

  try {
    if (managedTx) await client.query("BEGIN");

    await client.query(
      `INSERT INTO users (id, name, email, role, password_hash, status, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,'Active',$6,$6)`,
      [userId, cleanName, cleanEmail, cleanRole, passwordHash, actorUserId],
    );

    await client.query(
      `INSERT INTO staff_profiles (id, user_id, employee_code, full_name, designation, primary_branch_id, primary_department_id, status, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Active',$8,$8)`,
      [staffId, userId, empCode, cleanName, designation || `${cleanRole} Staff`, branchId, departmentId, actorUserId],
    );

    await client.query(
      `INSERT INTO staff_assignments (id, user_id, role_code, branch_id, department_id, location_name, shift_label, status, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Active',$8,$8)`,
      [asnId, userId, cleanRole, branchId, departmentId, locationName, shiftLabel, actorUserId],
    );

    let doctorId = null;
    if (DOCTOR_ROLES.has(cleanRole)) {
      doctorId = `DOC-${tag}${suffix}`;
      await client.query(
        `INSERT INTO doctors (id, name, specialty, days, start_time, end_time, status, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,'Active',$7,$7)`,
        [doctorId, cleanName, specialty, days, startTime, endTime, actorUserId],
      );
    }

    await recordAuthAudit(client, {
      requestId,
      actorUserId,
      actorRole,
      entityId: userId,
      action: "staff_created",
      metadata: { email: cleanEmail, role: cleanRole, branchId, departmentId, doctorId },
    });

    if (managedTx) await client.query("COMMIT");
    return {
      ok: true,
      data: { userId, staffId, assignmentId: asnId, doctorId, name: cleanName, email: cleanEmail, role: cleanRole, branchId },
    };
  } catch (err) {
    if (managedTx) await client.query("ROLLBACK");
    if (err?.code === "23505") {
      return { ok: false, code: "CONFLICT", error: "A user with that email already exists." };
    }
    throw err;
  } finally {
    if (managedTx && typeof client.release === "function") client.release();
  }
}

/**
 * Adds a new department to the `departments` directory in Neon Postgres.
 */
export async function createDepartmentRecord(
  db,
  { name, categoryId = 1, categoryName = "General", workflow = "Standard clinical workflow", records = "Department records", moduleLink = null, actorUserId = "system", actorRole = "Admin", requestId = null },
) {
  const cleanName = String(name || "").trim();
  if (!cleanName) {
    return { ok: false, code: "VALIDATION_ERROR", error: "Department name is required." };
  }

  const nextIdRes = await db.query(`SELECT COALESCE(MAX(id), 0)::int + 1 AS next_id FROM departments`);
  const id = nextIdRes.rows[0].next_id;
  const code = `DEPT-${String(id).padStart(3, "0")}`;

  const inserted = await db.query(
    `INSERT INTO departments (id, code, name, category_id, category_name, workflow, records, module_link, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Active')
     RETURNING id, code, name, category_id, category_name, workflow, records, module_link, status`,
    [id, code, cleanName, Number(categoryId) || 1, String(categoryName), String(workflow), String(records), moduleLink],
  );

  await recordAuthAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: code,
    action: "department_created",
    metadata: { name: cleanName, categoryName },
  });

  return { ok: true, data: inserted.rows[0] };
}

/**
 * Updates a user's status (`Active` / `Locked` / `Inactive`).
 * Locking or deactivating immediately revokes all active DB sessions.
 */
export async function updateUserStatus(db, { userId, status, actorUserId = "system", actorRole = "Admin", requestId = null }) {
  const allowed = new Set(["Active", "Locked", "Inactive"]);
  if (!allowed.has(status)) {
    return { ok: false, code: "VALIDATION_ERROR", error: "Status must be Active, Locked, or Inactive." };
  }
  const updated = await db.query(
    `UPDATE users SET status = $1, updated_at = NOW(), updated_by = $2 WHERE id = $3 RETURNING id, email, role, status`,
    [status, actorUserId, userId],
  );
  if (updated.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "User not found." };

  let revoked = 0;
  if (status !== "Active") {
    revoked = await revokeAllUserSessions(db, userId, `status_${status.toLowerCase()}`, true);
  }
  await recordAuthAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: userId,
    action: "user_status_updated",
    metadata: { status, revokedSessions: revoked },
  });
  return { ok: true, data: { ...updated.rows[0], revokedSessions: revoked } };
}

/**
 * Changes a user's primary role and immediately revokes all active DB sessions
 * by bumping `token_version`.
 */
export async function updateUserRole(db, { userId, role, actorUserId = "system", actorRole = "Admin", requestId = null }) {
  const cleanRole = String(role || "").trim();
  if (!cleanRole) return { ok: false, code: "VALIDATION_ERROR", error: "Role is required." };

  const updated = await db.query(
    `UPDATE users SET role = $1, updated_at = NOW(), updated_by = $2 WHERE id = $3 RETURNING id, email, role`,
    [cleanRole, actorUserId, userId],
  );
  if (updated.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "User not found." };

  const revoked = await revokeAllUserSessions(db, userId, "role_changed", true);
  await recordAuthAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: userId,
    action: "user_role_updated",
    metadata: { newRole: cleanRole, revokedSessions: revoked },
  });
  return { ok: true, data: { ...updated.rows[0], revokedSessions: revoked } };
}
