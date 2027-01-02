import crypto from "node:crypto";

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

export function resolveStaffCategory(roleCode) {
  return CATEGORY_BY_ROLE[roleCode] || "Support";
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
  if (!vacancyId || !String(fullName || "").trim() || !cleanEmail) {
    return { ok: false, code: "VALIDATION_ERROR", error: "vacancyId, fullName, and email are required." };
  }
  const id = makeId("APP");
  const inserted = await db.query(
    `INSERT INTO hr_applicants (id, vacancy_id, full_name, email, phone, resume_ref, stage, notes)
     VALUES ($1,$2,$3,$4,$5,$6,'Applied',$7)
     RETURNING *`,
    [id, vacancyId, String(fullName).trim(), cleanEmail, phone, resumeRef, String(notes || "")],
  );
  return { ok: true, data: inserted.rows[0] };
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
  await db.query(`UPDATE hr_applicants SET stage = 'Interview', updated_at = NOW() WHERE id = $1`, [applicantId]);
  return { ok: true, data: inserted.rows[0] };
}

export async function createOffer(db, { applicantId, branchId = "BRN-001", departmentId = null, roleCode, salaryCents = 0, joiningDate, actorUserId = "system", actorRole = "HR", requestId = null }) {
  if (!applicantId || !roleCode || !joiningDate) {
    return { ok: false, code: "VALIDATION_ERROR", error: "applicantId, roleCode, and joiningDate are required." };
  }
  const id = makeId("OFR");
  const staffCategory = resolveStaffCategory(roleCode);
  const inserted = await db.query(
    `INSERT INTO hr_offers (id, applicant_id, branch_id, department_id, role_code, staff_category, salary_cents, joining_date, status, proposed_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PendingApproval',$9)
     RETURNING *`,
    [id, applicantId, branchId, departmentId, roleCode, staffCategory, Math.max(0, Math.round(Number(salaryCents) || 0)), joiningDate, actorUserId],
  );
  await db.query(`UPDATE hr_applicants SET stage = 'Offered', updated_at = NOW() WHERE id = $1`, [applicantId]);
  await logHrAudit(db, { requestId, actorUserId, actorRole, branchId, departmentId, entityId: id, action: "offer_created", metadata: { applicantId, roleCode, joiningDate } });
  return { ok: true, data: inserted.rows[0] };
}

/**
 * Atomic Approved Hire:
 *   1. Blocks self-approval
 *   2. Blocks duplicate hire for the same offer
 *   3. Approves offer + marks applicant Hired
 *   4. Creates UNIQUE employee record in `hr_employees`
 *   5. Auto-generates role-aware onboarding checklist in `hr_onboarding_checklists`
 *   6. Logs structured audit event
 */
export async function approveOfferAndHire(db, { offerId, approverUserId, approverRole, requestId = null }) {
  const client = typeof db.connect === "function" ? await db.connect() : db;
  const managedTx = typeof db.connect === "function";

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
    const empRes = await client.query(
      `INSERT INTO hr_employees (
         id, employee_code, offer_id, full_name, email, phone,
         role_code, staff_category, branch_id, department_id, joining_date, status, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'Onboarding',$12)
       RETURNING *`,
      [
        empId,
        employeeCode,
        offer.id,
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
      metadata: { offerId, employeeCode, staffCategory: offer.staff_category, checklistCount: checklist.length },
    });

    if (managedTx) await client.query("COMMIT");
    return { ok: true, data: { employee: empRes.rows[0], checklist } };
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

export async function toggleOnboardingChecklistItem(db, { employeeId, itemId, isCompleted, actorUserId = "system", actorRole = "HR", requestId = null }) {
  const done = Boolean(isCompleted);
  const updated = await db.query(
    `UPDATE hr_onboarding_checklists
     SET is_completed = $1,
         completed_by = CASE WHEN $1 THEN $2 ELSE NULL END,
         completed_at = CASE WHEN $1 THEN NOW() ELSE NULL END
     WHERE employee_id = $3 AND id = $4
     RETURNING id, employee_id AS "employeeId", item_key AS "itemKey", item_label AS "itemLabel",
               is_completed AS "isCompleted", completed_by AS "completedBy", completed_at AS "completedAt"`,
    [done, actorUserId, employeeId, itemId],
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
    metadata: { itemId, pendingCount, employeeStatus },
  });

  return { ok: true, data: { item: updated.rows[0], pendingCount, employeeStatus } };
}
