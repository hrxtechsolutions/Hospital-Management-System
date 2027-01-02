import crypto from "node:crypto";
import { hashPasswordScrypt } from "./auth.mjs";
import { sendAndLogHrEmail } from "./mailer.mjs";

const CATEGORY_BY_ROLE = {
  Doctor: "Doctor",
  Surgeon: "Doctor",
  Anesthesiologist: "Doctor",
  Nurse: "Nurse",
  NursingSupervisor: "Nurse",
  Lab: "Diagnostics",
  Pathologist: "Diagnostics",
  LabTechnician: "Diagnostics",
  Radiologist: "Diagnostics",
  RadiologyTechnician: "Diagnostics",
  BloodBankStaff: "Diagnostics",
  Pharmacy: "Pharmacy",
  PharmacyTechnician: "Pharmacy",
  SuperAdmin: "Admin",
  Admin: "Admin",
  HospitalManagement: "Admin",
  DepartmentHead: "Admin",
  BranchManager: "Admin",
  HR: "Admin",
};

const DEFAULT_LOCATION_BY_CATEGORY = {
  Doctor: "OPD-1",
  Nurse: "General Ward",
  Diagnostics: "Central Laboratory",
  Pharmacy: "OPD Pharmacy",
  Admin: "Administration Office",
  Support: "Registration Desk",
};

export function resolveStaffCategory(roleCode) {
  return CATEGORY_BY_ROLE[roleCode] || "Support";
}

export function generateTempPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const raw = Array.from(crypto.randomBytes(10), (b) => alphabet[b % alphabet.length]).join("");
  return `Nrm-${raw}`;
}

export function buildOnboardingChecklist(staffCategory) {
  const base = [
    { key: "id_verification", label: "Verify government ID & address proof" },
    { key: "offer_signed", label: "Collect signed offer letter & NDA" },
    { key: "it_account", label: "Provision niramio login & branch assignment" },
    { key: "badge_issue", label: "Issue hospital ID badge & access pass" },
    { key: "safety_orientation", label: "Complete hospital safety & infection control orientation" },
  ];
  if (staffCategory === "Doctor") {
    base.push(
      { key: "medical_license", label: "Verify medical council registration & degree" },
      { key: "privileging", label: "Complete clinical privileging & OPD/OT schedule" },
    );
  } else if (staffCategory === "Nurse") {
    base.push(
      { key: "nursing_license", label: "Verify nursing council registration" },
      { key: "ward_handover_training", label: "Complete ward handover & medication safety training" },
    );
  } else if (staffCategory === "Diagnostics" || staffCategory === "Pharmacy") {
    base.push({ key: "domain_certification", label: "Verify lab/pharmacy council license & SOP training" });
  }
  return base;
}

function makeId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

async function logHrAudit(db, { requestId = null, actorUserId = "system", actorRole = "HR", branchId = null, departmentId = null, entityId, action, metadata = {} }) {
  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, branch_id, department_id, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,$4,$5,'hr',$6,$7,$8::jsonb)`,
      [requestId, actorUserId, actorRole, branchId, departmentId, entityId, action, JSON.stringify(metadata)],
    )
    .catch(() => {});
}

export async function createRequisition(db, { branchId = "BRN-001", departmentId = null, roleCode, title, headcount = 1, justification = "", actorUserId = "system", actorRole = "HR", requestId = null }) {
  if (!roleCode || !String(title || "").trim()) {
    return { ok: false, code: "VALIDATION_ERROR", error: "roleCode and title are required." };
  }
  const id = makeId("REQ");
  const staffCategory = resolveStaffCategory(roleCode);
  const res = await db.query(
    `INSERT INTO hr_requisitions (id, branch_id, department_id, role_code, staff_category, title, headcount, justification, status, requested_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PendingApproval',$9)
     RETURNING *`,
    [id, branchId, departmentId, roleCode, staffCategory, String(title).trim(), Math.max(1, Number(headcount) || 1), String(justification || ""), actorUserId],
  );
  await logHrAudit(db, { requestId, actorUserId, actorRole, branchId, departmentId, entityId: id, action: "requisition_created", metadata: { roleCode, headcount } });
  return { ok: true, data: res.rows[0] };
}

export async function approveRequisition(db, { requisitionId, approverUserId, approverRole, decision = "Approved", requestId = null }) {
  if (!["Approved", "Rejected"].includes(decision)) {
    return { ok: false, code: "VALIDATION_ERROR", error: "decision must be Approved or Rejected." };
  }
  const found = await db.query(`SELECT id, requested_by, branch_id, department_id FROM hr_requisitions WHERE id = $1 LIMIT 1`, [requisitionId]);
  if (found.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Requisition not found." };
  const reqRow = found.rows[0];
  if (reqRow.requested_by === approverUserId) {
    return { ok: false, code: "FORBIDDEN", error: "Self-approval of HR requisitions is prohibited." };
  }
  const updated = await db.query(
    `UPDATE hr_requisitions SET status = $1, approved_by = $2, approved_at = NOW(), updated_at = NOW() WHERE id = $3 RETURNING *`,
    [decision, approverUserId, requisitionId],
  );
  await logHrAudit(db, { requestId, actorUserId: approverUserId, actorRole: approverRole, branchId: reqRow.branch_id, departmentId: reqRow.department_id, entityId: requisitionId, action: `requisition_${decision.toLowerCase()}` });
  return { ok: true, data: updated.rows[0] };
}

export async function createVacancy(db, { requisitionId, title = null, actorUserId = "system", actorRole = "HR", requestId = null }) {
  const reqRes = await db.query(`SELECT id, branch_id, department_id, title, status FROM hr_requisitions WHERE id = $1 LIMIT 1`, [requisitionId]);
  if (reqRes.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Requisition not found." };
  const reqRow = reqRes.rows[0];
  if (reqRow.status !== "Approved") {
    return { ok: false, code: "CONFLICT", error: "Vacancy can only be published from an Approved requisition." };
  }
  const id = makeId("VAC");
  const inserted = await db.query(
    `INSERT INTO hr_vacancies (id, requisition_id, branch_id, department_id, title, status, created_by)
     VALUES ($1,$2,$3,$4,$5,'Open',$6)
     RETURNING *`,
    [id, requisitionId, reqRow.branch_id, reqRow.department_id, String(title || reqRow.title).trim(), actorUserId],
  );
  await logHrAudit(db, { requestId, actorUserId, actorRole, branchId: reqRow.branch_id, departmentId: reqRow.department_id, entityId: id, action: "vacancy_created", metadata: { requisitionId } });
  return { ok: true, data: inserted.rows[0] };
}

export async function addApplicant(db, { vacancyId, fullName, email, phone = null, resumeRef = null, notes = "" }) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanName = String(fullName || "").trim();
  if (!vacancyId || !cleanName || !cleanEmail) {
    return { ok: false, code: "VALIDATION_ERROR", error: "vacancyId, fullName, and email are required." };
  }
  const id = makeId("APP");
  const inserted = await db.query(
    `INSERT INTO hr_applicants (id, vacancy_id, full_name, email, phone, resume_ref, stage, notes)
     VALUES ($1,$2,$3,$4,$5,$6,'Applied',$7)
     RETURNING *`,
    [id, vacancyId, cleanName, cleanEmail, phone, resumeRef, String(notes || "")],
  );

  const notification = await sendAndLogHrEmail(db, {
    to: cleanEmail,
    name: cleanName,
    stage: "applicant_added",
    entityId: id,
    subject: "niramio Hospital — Application Received",
    bodyText: `Dear ${cleanName},\n\nThank you for applying to niramio Hospital. Your application (${id}) has been received and our HR team will keep you updated at every step.\n\nBest regards,\nniramio HR Team`,
  });

  return { ok: true, data: { ...inserted.rows[0], notification } };
}

export async function recordInterview(db, { applicantId, interviewerUserId, scheduledAt, score = null, feedback = "", recommendation = "Hire" }) {
  if (!applicantId || !interviewerUserId || !scheduledAt) {
    return { ok: false, code: "VALIDATION_ERROR", error: "applicantId, interviewerUserId, and scheduledAt are required." };
  }
  const id = makeId("INT");
  const inserted = await db.query(
    `INSERT INTO hr_interviews (id, applicant_id, interviewer_user_id, scheduled_at, score, feedback, recommendation)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     RETURNING *`,
    [id, applicantId, interviewerUserId, scheduledAt, score, String(feedback || ""), recommendation],
  );
  const appRes = await db.query(
    `UPDATE hr_applicants SET stage = 'Interview', updated_at = NOW() WHERE id = $1 RETURNING full_name, email`,
    [applicantId],
  );
  const app = appRes.rows?.[0];
  let notification = null;
  if (app?.email) {
    notification = await sendAndLogHrEmail(db, {
      to: app.email,
      name: app.full_name,
      stage: "interview_scheduled",
      entityId: id,
      subject: "niramio Hospital — Interview Update",
      bodyText: `Dear ${app.full_name},\n\nYour interview (${id}) is scheduled for ${new Date(scheduledAt).toLocaleString()}. Current stage: Interview.\n\nBest regards,\nniramio HR Team`,
    });
  }
  return { ok: true, data: { ...inserted.rows[0], notification } };
}

export async function createOffer(db, { applicantId, branchId = "BRN-001", departmentId = null, roleCode, salaryCents = 0, joiningDate, actorUserId = "system", actorRole = "HR", requestId = null }) {
  if (!applicantId || !roleCode || !joiningDate) {
    return { ok: false, code: "VALIDATION_ERROR", error: "applicantId, roleCode, and joiningDate are required." };
  }
  const id = makeId("OFR");
  const staffCategory = resolveStaffCategory(roleCode);
  const safeSalary = Math.max(0, Math.round(Number(salaryCents) || 0));
  const inserted = await db.query(
    `INSERT INTO hr_offers (id, applicant_id, branch_id, department_id, role_code, staff_category, salary_cents, joining_date, status, proposed_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PendingApproval',$9)
     RETURNING *`,
    [id, applicantId, branchId, departmentId, roleCode, staffCategory, safeSalary, joiningDate, actorUserId],
  );
  const appRes = await db.query(
    `UPDATE hr_applicants SET stage = 'Offered', updated_at = NOW() WHERE id = $1 RETURNING full_name, email`,
    [applicantId],
  );
  await logHrAudit(db, { requestId, actorUserId, actorRole, branchId, departmentId, entityId: id, action: "offer_created", metadata: { applicantId, roleCode, joiningDate } });

  const app = appRes.rows?.[0];
  let notification = null;
  if (app?.email) {
    notification = await sendAndLogHrEmail(db, {
      to: app.email,
      name: app.full_name,
      stage: "offer_created",
      entityId: id,
      subject: `niramio Hospital — Offer Proposed (${roleCode})`,
      bodyText: `Dear ${app.full_name},\n\nAn employment offer (${id}) has been created for the role of ${roleCode} with a joining date of ${joiningDate}. Once approved by hospital administration, you will receive your platform login credentials.\n\nBest regards,\nniramio HR Team`,
    });
  }
  return { ok: true, data: { ...inserted.rows[0], notification } };
}

/**
 * Atomic Approved Hire:
 *   1. Blocks self-approval
 *   2. Blocks duplicate hire for the same offer
 *   3. Approves offer + marks applicant Hired
 *   4. Auto-provisions real niramio platform login (users + staff_profiles + staff_assignments)
 *   5. Creates UNIQUE employee record in `hr_employees` (linked to user_id)
 *   6. Auto-generates role-aware onboarding checklist in `hr_onboarding_checklists`
 *   7. Sends/logs welcome credentials email (redacted in DB notification log)
 *   8. Logs structured audit event
 */
export async function approveOfferAndHire(db, { offerId, approverUserId, approverRole, requestId = null }) {
  const client = typeof db.connect === "function" ? await db.connect() : db;
  const managedTx = typeof db.connect === "function";

  let provisionedLogin = null;
  let mailPayload = null;

  try {
    if (managedTx) await client.query("BEGIN");

    const offerRes = await client.query(
      `SELECT o.*, a.full_name, a.email, a.phone
       FROM hr_offers o
       JOIN hr_applicants a ON a.id = o.applicant_id
       WHERE o.id = $1
       LIMIT 1`,
      [offerId],
    );
    if (offerRes.rowCount === 0) {
      if (managedTx) await client.query("ROLLBACK");
      return { ok: false, code: "NOT_FOUND", error: "Offer not found." };
    }
    const offer = offerRes.rows[0];

    if (offer.proposed_by === approverUserId) {
      if (managedTx) await client.query("ROLLBACK");
      return { ok: false, code: "FORBIDDEN", error: "Self-approval of hiring offers is prohibited." };
    }
    if (offer.status === "Approved") {
      if (managedTx) await client.query("ROLLBACK");
      return { ok: false, code: "CONFLICT", error: "This offer has already been approved and hired." };
    }

    await client.query(
      `UPDATE hr_offers SET status = 'Approved', approved_by = $1, approved_at = NOW(), updated_at = NOW() WHERE id = $2`,
      [approverUserId, offerId],
    );
    await client.query(
      `UPDATE hr_applicants SET stage = 'Hired', updated_at = NOW() WHERE id = $1`,
      [offer.applicant_id],
    );

    const empId = makeId("EMP");
    const employeeCode = `EMP-${crypto.randomInt(10000, 99999)}`;

    // Auto-provision platform login only when running against full DB (has users table)
    let linkedUserId = null;
    if (managedTx) {
      const cleanEmail = String(offer.email || "").trim().toLowerCase();
      const existingUser = await client.query(
        `SELECT id, role FROM users WHERE LOWER(email) = $1 LIMIT 1`,
        [cleanEmail],
      );
      if (existingUser.rowCount > 0) {
        linkedUserId = existingUser.rows[0].id;
        provisionedLogin = {
          userId: linkedUserId,
          email: cleanEmail,
          role: existingUser.rows[0].role,
          temporaryPassword: null,
          created: false,
        };
      } else {
        linkedUserId = makeId("USR");
        const tempPassword = generateTempPassword();
        const passwordHash = hashPasswordScrypt(tempPassword);
        await client.query(
          `INSERT INTO users (id, email, password_hash, role, name, status, failed_login_attempts, token_version)
           VALUES ($1, $2, $3, $4, $5, 'Active', 0, 1)`,
          [linkedUserId, cleanEmail, passwordHash, offer.role_code, offer.full_name],
        );

        const defaultLoc = DEFAULT_LOCATION_BY_CATEGORY[offer.staff_category] || "Administration Office";
        await client.query(
          `INSERT INTO locations (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`,
          [defaultLoc, `${defaultLoc} workspace`],
        );

        await client.query(
          `INSERT INTO staff_profiles (id, user_id, employee_code, full_name, designation, primary_branch_id, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'Active')
           ON CONFLICT (id) DO NOTHING`,
          [makeId("STF"), linkedUserId, employeeCode, offer.full_name, offer.role_code, offer.branch_id],
        );

        await client.query(
          `INSERT INTO staff_assignments (id, user_id, role_code, branch_id, location_name, status)
           VALUES ($1, $2, $3, $4, $5, 'Active')
           ON CONFLICT (id) DO NOTHING`,
          [makeId("ASN"), linkedUserId, offer.role_code, offer.branch_id, defaultLoc],
        );

        provisionedLogin = {
          userId: linkedUserId,
          email: cleanEmail,
          role: offer.role_code,
          temporaryPassword: tempPassword,
          created: true,
        };
      }

      mailPayload = {
        to: cleanEmail,
        name: offer.full_name,
        stage: "hire_approved_credentials",
        entityId: empId,
        subject: `Welcome to niramio Hospital — Employee ID ${employeeCode} & Login`,
        bodyText: provisionedLogin.created
          ? `Dear ${offer.full_name},\n\nCongratulations! Your offer (${offerId}) has been approved.\n\nEmployee Code: ${employeeCode}\nRole: ${offer.role_code}\nLogin Email: ${cleanEmail}\nTemporary Password: ${provisionedLogin.temporaryPassword}\n\nPlease sign in and complete your onboarding prerequisites.\n\nBest regards,\nniramio HR Team`
          : `Dear ${offer.full_name},\n\nCongratulations! Your offer (${offerId}) has been approved.\n\nEmployee Code: ${employeeCode}\nRole: ${offer.role_code}\nYour existing account (${cleanEmail}) is linked to this employee record.\n\nBest regards,\nniramio HR Team`,
        redactedPreview: provisionedLogin.created
          ? `Welcome email queued/sent to ${cleanEmail} with Employee Code ${employeeCode}, role ${offer.role_code}, and a temporary password (redacted for security).`
          : `Welcome email queued/sent to ${cleanEmail} confirming Employee Code ${employeeCode} linked to existing account.`,
      };
    }

    const empRes = await client.query(
      `INSERT INTO hr_employees (
         id, employee_code, offer_id, user_id, full_name, email, phone,
         role_code, staff_category, branch_id, department_id, joining_date, status, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Onboarding',$13)
       RETURNING *`,
      [
        empId,
        employeeCode,
        offer.id,
        linkedUserId,
        offer.full_name,
        offer.email,
        offer.phone,
        offer.role_code,
        offer.staff_category,
        offer.branch_id,
        offer.department_id,
        offer.joining_date,
        approverUserId,
      ],
    );

    const items = buildOnboardingChecklist(offer.staff_category);
    const checklist = [];
    for (const item of items) {
      const itemId = makeId("CHK");
      const cRes = await client.query(
        `INSERT INTO hr_onboarding_checklists (id, employee_id, item_key, item_label, is_completed)
         VALUES ($1,$2,$3,$4,FALSE)
         RETURNING id, item_key, item_label, is_completed`,
        [itemId, empId, item.key, item.label],
      );
      checklist.push(cRes.rows[0]);
    }

    await logHrAudit(client, {
      requestId,
      actorUserId: approverUserId,
      actorRole: approverRole,
      branchId: offer.branch_id,
      departmentId: offer.department_id,
      entityId: empId,
      action: "hire_approved_employee_created",
      metadata: {
        offerId,
        employeeCode,
        staffCategory: offer.staff_category,
        checklistCount: checklist.length,
        loginProvisioned: Boolean(provisionedLogin?.created),
      },
    });

    if (managedTx) await client.query("COMMIT");

    let notification = null;
    if (mailPayload) {
      notification = await sendAndLogHrEmail(db, mailPayload);
    }

    return { ok: true, data: { employee: empRes.rows[0], checklist, provisionedLogin, notification } };
  } catch (err) {
    if (managedTx) await client.query("ROLLBACK");
    if (err?.code === "23505") {
      return { ok: false, code: "CONFLICT", error: "An employee record already exists for this offer or email." };
    }
    throw err;
  } finally {
    if (managedTx && typeof client.release === "function") client.release();
  }
}

export async function toggleOnboardingChecklistItem(db, {
  employeeId,
  itemId,
  isCompleted,
  evidenceNote = undefined,
  evidenceRef = undefined,
  actorUserId = "system",
  actorRole = "HR",
  requestId = null,
}) {
  const done = Boolean(isCompleted);
  const noteVal = evidenceNote === undefined ? null : String(evidenceNote || "").trim();
  const refVal = evidenceRef === undefined ? null : String(evidenceRef || "").trim();

  const updated = await db.query(
    `UPDATE hr_onboarding_checklists
     SET is_completed = $1,
         completed_by = CASE WHEN $1 THEN $2 ELSE NULL END,
         completed_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
         evidence_note = COALESCE($5, evidence_note),
         evidence_ref = COALESCE($6, evidence_ref),
         verified_by = CASE WHEN $1 THEN $2 ELSE verified_by END,
         verified_at = CASE WHEN $1 THEN NOW() ELSE verified_at END
     WHERE employee_id = $3 AND id = $4
     RETURNING id, employee_id AS "employeeId", item_key AS "itemKey", item_label AS "itemLabel",
               is_completed AS "isCompleted", completed_by AS "completedBy", completed_at AS "completedAt",
               evidence_note AS "evidenceNote", evidence_ref AS "evidenceRef",
               verified_by AS "verifiedBy", verified_at AS "verifiedAt"`,
    [done, actorUserId, employeeId, itemId, noteVal, refVal],
  );
  if (updated.rowCount === 0) {
    return { ok: false, code: "NOT_FOUND", error: "Checklist item not found." };
  }

  const remaining = await db.query(
    `SELECT COUNT(*)::int AS pending FROM hr_onboarding_checklists WHERE employee_id = $1 AND is_completed = FALSE`,
    [employeeId],
  );
  const pendingCount = remaining.rows[0]?.pending ?? 0;
  let employeeStatus = null;
  if (pendingCount === 0) {
    const empRes = await db.query(
      `UPDATE hr_employees SET status = 'Active', updated_at = NOW() WHERE id = $1 AND status = 'Onboarding' RETURNING status`,
      [employeeId],
    );
    employeeStatus = empRes.rows[0]?.status || "Active";
  } else {
    const empRes = await db.query(
      `UPDATE hr_employees SET status = 'Onboarding', updated_at = NOW() WHERE id = $1 AND status = 'Active' RETURNING status`,
      [employeeId],
    );
    employeeStatus = empRes.rows[0]?.status || "Onboarding";
  }

  await logHrAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    entityId: employeeId,
    action: done ? "onboarding_item_completed" : "onboarding_item_reopened",
    metadata: { itemId, pendingCount, employeeStatus, hasEvidence: Boolean(noteVal || refVal) },
  });

  return { ok: true, data: { item: updated.rows[0], pendingCount, employeeStatus } };
}

export async function separateEmployee(db, {
  employeeId,
  reason = "",
  actorUserId = "system",
  actorRole = "HR",
  requestId = null,
}) {
  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 5) {
    return { ok: false, code: "VALIDATION_ERROR", error: "A separation reason (min 5 characters) is required." };
  }

  const found = await db.query(
    `SELECT id, employee_code, user_id, email, full_name, status, branch_id, department_id
     FROM hr_employees WHERE id = $1 LIMIT 1`,
    [employeeId],
  );
  if (found.rowCount === 0) {
    return { ok: false, code: "NOT_FOUND", error: "Employee record not found." };
  }
  const emp = found.rows[0];
  if (emp.status === "Separated") {
    return { ok: false, code: "CONFLICT", error: "Employee is already separated." };
  }

  const updated = await db.query(
    `UPDATE hr_employees
     SET status = 'Separated', updated_at = NOW()
     WHERE id = $1
     RETURNING id, employee_code AS "employeeCode", full_name AS "fullName", email,
               role_code AS "roleCode", staff_category AS "staffCategory", status`,
    [employeeId],
  );

  let loginLocked = false;
  let targetUserId = emp.user_id || null;
  if (!targetUserId && emp.email) {
    const uRes = await db.query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [emp.email],
    );
    targetUserId = uRes.rows?.[0]?.id || null;
  }

  if (targetUserId) {
    await db.query(
      `UPDATE users
       SET status = 'Locked', token_version = COALESCE(token_version, 1) + 1, updated_at = NOW()
       WHERE id = $1`,
      [targetUserId],
    );
    await db
      .query(
        `UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [targetUserId],
      )
      .catch(() => {});
    loginLocked = true;
  }

  await logHrAudit(db, {
    requestId,
    actorUserId,
    actorRole,
    branchId: emp.branch_id,
    departmentId: emp.department_id,
    entityId: employeeId,
    action: "employee_separated",
    metadata: { employeeCode: emp.employee_code, reason: cleanReason, loginLocked, linkedUserId: targetUserId },
  });

  return { ok: true, data: { employee: updated.rows[0], loginLocked } };
}
