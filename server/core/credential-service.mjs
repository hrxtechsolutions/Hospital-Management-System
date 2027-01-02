import crypto from "node:crypto";
import { sendAndLogHrEmail } from "./mailer.mjs";

const REQUIRED_CREDENTIAL_BY_PRIVILEGE = {
  prescribe: ["MedicalLicense"],
  admit_patient: ["MedicalLicense"],
  perform_surgery: ["MedicalLicense"],
  administer_anesthesia: ["MedicalLicense"],
  verify_lab_result: ["LabCertification", "MedicalLicense"],
  release_radiology_report: ["MedicalLicense", "LabCertification"],
  dispense_controlled_drug: ["PharmacyLicense"],
};

function makeId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function isDateExpired(dateStr, now = new Date()) {
  if (!dateStr) return false;
  const todayIso = now.toISOString().slice(0, 10);
  const expIso = String(dateStr).slice(0, 10);
  return expIso < todayIso;
}

async function logAudit(db, { requestId = null, actorUserId = "system", actorRole = "HR", entityId, action, metadata = {} }) {
  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,'hr_credential',$4,$5,$6::jsonb)`,
      [requestId, actorUserId, actorRole, entityId, action, JSON.stringify(metadata)],
    )
    .catch(() => {});
}

export async function addEmployeeCredential(db, {
  employeeId,
  credentialType,
  licenseNumber,
  issuingAuthority = null,
  issuedDate = null,
  expiryDate = null,
  documentRef = null,
  actorUserId = "system",
  actorRole = "HR",
  requestId = null,
}) {
  if (!employeeId || !credentialType || !String(licenseNumber || "").trim()) {
    return { ok: false, code: "VALIDATION_ERROR", error: "employeeId, credentialType, and licenseNumber are required." };
  }
  const id = makeId("CRD");
  const status = isDateExpired(expiryDate) ? "Expired" : "Pending";
  const inserted = await db.query(
    `INSERT INTO hr_employee_credentials (
       id, employee_id, credential_type, license_number, issuing_authority,
       issued_date, expiry_date, document_ref, verification_status, submitted_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING id, employee_id AS "employeeId", credential_type AS "credentialType",
               license_number AS "licenseNumber", issuing_authority AS "issuingAuthority",
               issued_date AS "issuedDate", expiry_date AS "expiryDate", document_ref AS "documentRef",
               verification_status AS "verificationStatus", submitted_by AS "submittedBy",
               verified_by AS "verifiedBy", verified_at AS "verifiedAt"`,
    [
      id,
      employeeId,
      credentialType,
      String(licenseNumber).trim(),
      issuingAuthority ? String(issuingAuthority).trim() : null,
      issuedDate || null,
      expiryDate || null,
      documentRef ? String(documentRef).trim() : null,
      status,
      actorUserId,
    ],
  );

  if (status === "Expired") {
    await db.query(
      `INSERT INTO hr_credential_review_tasks (id, employee_id, credential_id, task_type, due_date, status, assigned_role)
       VALUES ($1,$2,$3,'ExpiredCredential',$4,'Open','HR')`,
      [makeId("REV"), employeeId, id, expiryDate || null],
    );
  }

  await logAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: id,
    action: "credential_submitted",
    metadata: { employeeId, credentialType, status, expiryDate },
  });

  return { ok: true, data: inserted.rows[0] };
}

export async function verifyEmployeeCredential(db, {
  credentialId,
  decision = "Verified",
  rejectionReason = null,
  approverUserId,
  approverRole,
  requestId = null,
}) {
  if (!["Verified", "Rejected"].includes(decision)) {
    return { ok: false, code: "VALIDATION_ERROR", error: "decision must be Verified or Rejected." };
  }
  const found = await db.query(
    `SELECT id, employee_id, credential_type, expiry_date, submitted_by, verification_status
     FROM hr_employee_credentials WHERE id = $1 LIMIT 1`,
    [credentialId],
  );
  if (found.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Credential not found." };
  const cred = found.rows[0];

  if (cred.submitted_by === approverUserId) {
    return { ok: false, code: "FORBIDDEN", error: "Self-verification of employee credentials is prohibited." };
  }
  if (decision === "Verified" && isDateExpired(cred.expiry_date)) {
    await db.query(
      `UPDATE hr_employee_credentials SET verification_status = 'Expired', updated_at = NOW() WHERE id = $1`,
      [credentialId],
    );
    await db.query(
      `INSERT INTO hr_credential_review_tasks (id, employee_id, credential_id, task_type, due_date, status, assigned_role)
       VALUES ($1,$2,$3,'ExpiredCredential',$4,'Open','HR')`,
      [makeId("REV"), cred.employee_id, credentialId, cred.expiry_date || null],
    );
    return { ok: false, code: "CONFLICT", error: "Cannot verify an expired credential. Review task generated." };
  }

  const updated = await db.query(
    `UPDATE hr_employee_credentials
     SET verification_status = $1, verified_by = $2, verified_at = NOW(),
         rejection_reason = $3, updated_at = NOW()
     WHERE id = $4
     RETURNING id, employee_id AS "employeeId", credential_type AS "credentialType",
               license_number AS "licenseNumber", expiry_date AS "expiryDate",
               verification_status AS "verificationStatus", verified_by AS "verifiedBy", verified_at AS "verifiedAt"`,
    [decision, approverUserId, rejectionReason || null, credentialId],
  );

  await logAudit(db, {
    requestId,
    actorUserId: approverUserId,
    actorRole: approverRole,
    entityId: credentialId,
    action: `credential_${decision.toLowerCase()}`,
    metadata: { employeeId: cred.employee_id, credentialType: cred.credential_type },
  });

  return { ok: true, data: updated.rows[0] };
}

export async function grantClinicalPrivilege(db, {
  employeeId,
  privilegeCode,
  credentialId,
  approverUserId,
  approverRole,
  requestId = null,
}) {
  const allowedTypes = REQUIRED_CREDENTIAL_BY_PRIVILEGE[privilegeCode];
  if (!allowedTypes) {
    return { ok: false, code: "VALIDATION_ERROR", error: `Unknown privilegeCode: ${privilegeCode}` };
  }
  if (!employeeId || !credentialId) {
    return { ok: false, code: "VALIDATION_ERROR", error: "employeeId and credentialId are required." };
  }

  const credRes = await db.query(
    `SELECT id, employee_id, credential_type, expiry_date, verification_status, submitted_by
     FROM hr_employee_credentials WHERE id = $1 LIMIT 1`,
    [credentialId],
  );
  if (credRes.rowCount === 0) {
    return { ok: false, code: "NOT_FOUND", error: "Linked credential not found." };
  }
  const cred = credRes.rows[0];
  if (cred.employee_id !== employeeId) {
    return { ok: false, code: "FORBIDDEN", error: "Credential does not belong to this employee." };
  }
  if (!allowedTypes.includes(cred.credential_type)) {
    return { ok: false, code: "CONFLICT", error: `Privilege '${privilegeCode}' requires one of: ${allowedTypes.join(", ")}.` };
  }
  if (cred.verification_status !== "Verified") {
    return { ok: false, code: "FORBIDDEN", error: "Credential must be Verified before granting clinical privileges." };
  }
  if (isDateExpired(cred.expiry_date)) {
    return { ok: false, code: "FORBIDDEN", error: "Cannot grant privilege on an expired credential." };
  }
  if (cred.submitted_by === approverUserId) {
    return { ok: false, code: "FORBIDDEN", error: "Self-approval of clinical privileges is prohibited." };
  }

  const privId = makeId("PRV");
  const upserted = await db.query(
    `INSERT INTO hr_clinical_privileges (
       id, employee_id, privilege_code, credential_id, status, requested_by, approved_by, approved_at, suspension_reason
     ) VALUES ($1,$2,$3,$4,'Active',$5,$6,NOW(),NULL)
     ON CONFLICT (employee_id, privilege_code)
     DO UPDATE SET credential_id = EXCLUDED.credential_id, status = 'Active',
                   approved_by = EXCLUDED.approved_by, approved_at = NOW(),
                   suspension_reason = NULL, updated_at = NOW()
     RETURNING id, employee_id AS "employeeId", privilege_code AS "privilegeCode",
               credential_id AS "credentialId", status, approved_by AS "approvedBy", approved_at AS "approvedAt"`,
    [privId, employeeId, privilegeCode, credentialId, cred.submitted_by || approverUserId, approverUserId],
  );

  await logAudit(db, {
    requestId,
    actorUserId: approverUserId,
    actorRole: approverRole,
    entityId: upserted.rows[0].id,
    action: "clinical_privilege_granted",
    metadata: { employeeId, privilegeCode, credentialId },
  });

  return { ok: true, data: upserted.rows[0] };
}

/**
 * Checks clinical privilege INDEPENDENTLY of employment status.
 * A staff account alone (even Active) NEVER grants prescribing or lab verification rights.
 */
export async function evaluateClinicalActionAuthorization(db, { employeeId, privilegeCode, now = new Date() }) {
  const res = await db.query(
    `SELECT p.id, p.status AS priv_status, p.credential_id,
            c.verification_status, c.expiry_date, c.credential_type
     FROM hr_clinical_privileges p
     JOIN hr_employee_credentials c ON c.id = p.credential_id
     WHERE p.employee_id = $1 AND p.privilege_code = $2
     LIMIT 1`,
    [employeeId, privilegeCode],
  );

  if (res.rowCount === 0) {
    return { allowed: false, reason: `No active '${privilegeCode}' clinical privilege on file. A staff account alone does not grant this right.` };
  }
  const row = res.rows[0];
  if (row.priv_status !== "Active") {
    return { allowed: false, reason: `Clinical privilege '${privilegeCode}' is ${row.priv_status}.` };
  }
  if (row.verification_status !== "Verified") {
    return { allowed: false, reason: `Linked credential (${row.credential_type}) is ${row.verification_status}.` };
  }
  if (isDateExpired(row.expiry_date, now)) {
    return { allowed: false, reason: `Linked credential (${row.credential_type}) expired on ${String(row.expiry_date).slice(0, 10)}. Restricted action denied until approved review.` };
  }
  return { allowed: true, privilegeId: row.id, credentialId: row.credential_id };
}

export async function scanAndCreateExpiryReviewTasks(db, { now = new Date(), actorUserId = "system", actorRole = "System", requestId = null } = {}) {
  const todayIso = now.toISOString().slice(0, 10);
  const expiredRes = await db.query(
    `SELECT id, employee_id, credential_type, expiry_date
     FROM hr_employee_credentials
     WHERE expiry_date IS NOT NULL AND expiry_date < $1
       AND verification_status IN ('Verified', 'Pending')`,
    [todayIso],
  );

  const createdTasks = [];
  for (const cred of expiredRes.rows) {
    await db.query(
      `UPDATE hr_employee_credentials SET verification_status = 'Expired', updated_at = NOW() WHERE id = $1`,
      [cred.id],
    );
    await db.query(
      `UPDATE hr_clinical_privileges
       SET status = 'Suspended', suspension_reason = 'Linked credential expired', updated_at = NOW()
       WHERE credential_id = $1 AND status = 'Active'`,
      [cred.id],
    );

    const existingTask = await db.query(
      `SELECT id FROM hr_credential_review_tasks
       WHERE credential_id = $1 AND task_type = 'ExpiredCredential' AND status IN ('Open', 'InReview')
       LIMIT 1`,
      [cred.id],
    );
    if (existingTask.rowCount === 0) {
      const taskId = makeId("REV");
      const ins = await db.query(
        `INSERT INTO hr_credential_review_tasks (id, employee_id, credential_id, task_type, due_date, status, assigned_role)
         VALUES ($1,$2,$3,'ExpiredCredential',$4,'Open','HR')
         RETURNING id, employee_id AS "employeeId", credential_id AS "credentialId", task_type AS "taskType", due_date AS "dueDate", status`,
        [taskId, cred.employee_id, cred.id, cred.expiry_date],
      );
      createdTasks.push(ins.rows[0]);
      await logAudit(db, {
        requestId,
        actorUserId,
        actorRole,
        entityId: taskId,
        action: "expired_credential_review_task_created",
        metadata: { employeeId: cred.employee_id, credentialId: cred.id, expiryDate: cred.expiry_date },
      });
    }
  }

  return { ok: true, data: { expiredCount: expiredRes.rowCount, tasksCreated: createdTasks.length, tasks: createdTasks } };
}

export async function issueAppointmentLetter(db, {
  employeeId,
  salarySummary = "",
  termsSummary = "",
  actorUserId = "system",
  actorRole = "HR",
  requestId = null,
}) {
  const empRes = await db.query(
    `SELECT id, employee_code, full_name, email, role_code, joining_date FROM hr_employees WHERE id = $1 LIMIT 1`,
    [employeeId],
  );
  if (empRes.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Employee not found." };
  const emp = empRes.rows[0];

  const id = makeId("LTR");
  const letterRef = `APT-LTR-${crypto.randomInt(10000, 99999)}`;
  const inserted = await db.query(
    `INSERT INTO hr_appointment_letters (id, employee_id, letter_ref, role_code, joining_date, salary_summary, terms_summary, status, issued_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'Issued',$8)
     RETURNING id, employee_id AS "employeeId", letter_ref AS "letterRef", role_code AS "roleCode",
               joining_date AS "joiningDate", salary_summary AS "salarySummary", terms_summary AS "termsSummary",
               status, issued_at AS "issuedAt"`,
    [id, employeeId, letterRef, emp.role_code, emp.joining_date, String(salarySummary || ""), String(termsSummary || ""), actorUserId],
  );

  await logAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: id,
    action: "appointment_letter_issued",
    metadata: { employeeId, letterRef, roleCode: emp.role_code },
  });

  const notification = await sendAndLogHrEmail(db, {
    to: emp.email,
    name: emp.full_name,
    stage: "offer_created",
    entityId: id,
    subject: `niramio Hospital — Appointment Letter (${letterRef})`,
    bodyText: `Dear ${emp.full_name},\n\nYour formal appointment letter (${letterRef}) for the role of ${emp.role_code} (joining date: ${emp.joining_date}) has been issued.\n\nBest regards,\nniramio HR Team`,
  });

  return { ok: true, data: { letter: inserted.rows[0], notification } };
}
