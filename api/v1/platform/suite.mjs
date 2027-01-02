import crypto from "node:crypto";
import pg from "pg";
import { verifySessionToken } from "../../../server/core/auth.mjs";
import { validateDbSession } from "../../../server/core/session-service.mjs";
import {
  createRequisition,
  approveRequisition,
  createVacancy,
  addApplicant,
  recordInterview,
  createOffer,
  approveOfferAndHire,
  toggleOnboardingChecklistItem,
  separateEmployee,
} from "../../../server/core/hr-service.mjs";
import {
  addEmployeeCredential,
  verifyEmployeeCredential,
  grantClinicalPrivilege,
  evaluateClinicalActionAuthorization,
  scanAndCreateExpiryReviewTasks,
  issueAppointmentLetter,
} from "../../../server/core/credential-service.mjs";
import {
  createShiftRoster,
  publishRosterAvailability,
  recordAttendance,
  requestShiftSwap,
  approveShiftSwap,
} from "../../../server/core/roster-service.mjs";
import {
  getOrInitLeaveBalances,
  submitLeaveRequest,
  approveLeaveRequest,
  submitAttendanceCorrection,
  approveAttendanceCorrection,
  upsertSalaryStructure,
  generateVersionedPayrollInput,
} from "../../../server/core/leave-payroll-service.mjs";
import {
  ADMIN_TIER_RIGHTS,
  evaluateGovernanceAction,
  getLocationHierarchy,
  upsertVersionedSetting,
  createFacilityOverride,
  proposeServiceCatalogueItem,
  approveServiceCatalogueItem,
} from "../../../server/core/governance-service.mjs";

const { Pool } = pg;
let pool;
function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 2,
    });
  }
  return pool;
}

const SESSION_SECRET = process.env.HMS_SESSION_SECRET || "niramio-dev-session-secret-change-in-prod";
const AUDIT_READ_ROLES = new Set(["SuperAdmin", "Admin", "Auditor", "QualityOfficer", "HospitalManagement"]);

const STATUS_MAP = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INTERNAL_ERROR: 500,
};

function ok(res, data, status = 200) {
  return res.status(status).json({ ok: true, data });
}

function fail(res, code, message) {
  return res.status(STATUS_MAP[code] || 500).json({ ok: false, error: { code, message } });
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body || "{}");
    } catch {
      return {};
    }
  }
  return req.body;
}

async function loadMembershipScope(db, userId) {
  try {
    const res = await db.query(
      `SELECT branch_id, department_id FROM branch_memberships WHERE user_id = $1 AND status = 'Active'`,
      [userId],
    );
    return {
      branchIds: [...new Set(res.rows.map((r) => r.branch_id).filter(Boolean))],
      departmentIds: [...new Set(res.rows.map((r) => r.department_id).filter(Boolean))],
    };
  } catch {
    return { branchIds: [], departmentIds: [] };
  }
}

export default async function handler(req, res) {
  try {
    const db = getPool();
    const session = await validateDbSession(db, verifySessionToken(req.headers.cookie, SESSION_SECRET));
    if (!session) return fail(res, "UNAUTHORIZED", "Authentication required.");

    const rawUrl = (req.url || "").split("?")[0];
    const queryPath = req.query?.__path ? `/api/v1/platform/${String(req.query.__path).replace(/^\/+/, "")}` : "";
    const path = (queryPath || rawUrl).replace(/\/+$/, "");
    const method = (req.method || "GET").toUpperCase();
    const body = parseBody(req);

    // ── HR (D1-06) ─────────────────────────────────────────────────────────
    if (method === "GET" && path === "/api/v1/platform/hr/requisitions") {
      const status = req.query?.status ? String(req.query.status) : null;
      const rows = await db.query(
        `SELECT id, branch_id AS "branchId", department_id AS "departmentId", role_code AS "roleCode",
                staff_category AS "staffCategory", title, headcount, justification, status,
                requested_by AS "requestedBy", approved_by AS "approvedBy", created_at AS "createdAt"
         FROM hr_requisitions
         WHERE ($1::text IS NULL OR status = $1)
         ORDER BY created_at DESC LIMIT 100`,
        [status],
      );
      return ok(res, { requisitions: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/requisitions") {
      const r = await createRequisition(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    const reqApprove = path.match(/^\/api\/v1\/platform\/hr\/requisitions\/([^/]+)\/approve$/);
    if (method === "POST" && reqApprove) {
      const r = await approveRequisition(db, {
        requisitionId: decodeURIComponent(reqApprove[1]),
        approverUserId: session.userId,
        approverRole: session.role,
        decision: body.decision || "Approved",
      });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }

    if (method === "GET" && path === "/api/v1/platform/hr/vacancies") {
      const rows = await db.query(
        `SELECT id, requisition_id AS "requisitionId", branch_id AS "branchId", department_id AS "departmentId",
                title, status, published_at AS "publishedAt"
         FROM hr_vacancies ORDER BY created_at DESC LIMIT 100`,
      );
      return ok(res, { vacancies: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/vacancies") {
      const r = await createVacancy(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }

    if (method === "GET" && path === "/api/v1/platform/hr/applicants") {
      const vacancyId = req.query?.vacancyId ? String(req.query.vacancyId) : null;
      const rows = await db.query(
        `SELECT id, vacancy_id AS "vacancyId", full_name AS "fullName", email, phone, stage, created_at AS "createdAt"
         FROM hr_applicants
         WHERE ($1::text IS NULL OR vacancy_id = $1)
         ORDER BY created_at DESC LIMIT 100`,
        [vacancyId],
      );
      return ok(res, { applicants: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/applicants") {
      const r = await addApplicant(db, body);
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }

    if (method === "POST" && path === "/api/v1/platform/hr/interviews") {
      const r = await recordInterview(db, { ...body, interviewerUserId: body.interviewerUserId || session.userId });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }

    if (method === "GET" && path === "/api/v1/platform/hr/offers") {
      const status = req.query?.status ? String(req.query.status) : null;
      const rows = await db.query(
        `SELECT o.id, o.applicant_id AS "applicantId", a.full_name AS "applicantName", a.email AS "applicantEmail",
                o.role_code AS "roleCode", o.staff_category AS "staffCategory", o.salary_cents AS "salaryCents",
                o.joining_date AS "joiningDate", o.status, o.proposed_by AS "proposedBy", o.approved_by AS "approvedBy"
         FROM hr_offers o JOIN hr_applicants a ON a.id = o.applicant_id
         WHERE ($1::text IS NULL OR o.status = $1)
         ORDER BY o.created_at DESC LIMIT 100`,
        [status],
      );
      return ok(res, { offers: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/offers") {
      const r = await createOffer(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    const offerApprove = path.match(/^\/api\/v1\/platform\/hr\/offers\/([^/]+)\/approve$/);
    if (method === "POST" && offerApprove) {
      const r = await approveOfferAndHire(db, {
        offerId: decodeURIComponent(offerApprove[1]),
        approverUserId: session.userId,
        approverRole: session.role,
      });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }

    if (method === "GET" && path === "/api/v1/platform/hr/employees") {
      const branchId = req.query?.branchId ? String(req.query.branchId) : null;
      const category = req.query?.staffCategory ? String(req.query.staffCategory) : null;
      const rows = await db.query(
        `SELECT id, employee_code AS "employeeCode", offer_id AS "offerId", full_name AS "fullName",
                email, phone, role_code AS "roleCode", staff_category AS "staffCategory",
                branch_id AS "branchId", department_id AS "departmentId", joining_date AS "joiningDate", status
         FROM hr_employees
         WHERE ($1::text IS NULL OR branch_id = $1)
           AND ($2::text IS NULL OR staff_category = $2)
         ORDER BY created_at DESC`,
        [branchId, category],
      );
      return ok(res, { employees: rows.rows });
    }
    const chkList = path.match(/^\/api\/v1\/platform\/hr\/employees\/([^/]+)\/checklist$/);
    if (method === "GET" && chkList) {
      const empId = decodeURIComponent(chkList[1]);
      const rows = await db.query(
        `SELECT id, item_key AS "itemKey", item_label AS "itemLabel", is_completed AS "isCompleted",
                completed_by AS "completedBy", completed_at AS "completedAt",
                evidence_note AS "evidenceNote", evidence_ref AS "evidenceRef",
                verified_by AS "verifiedBy", verified_at AS "verifiedAt"
         FROM hr_onboarding_checklists WHERE employee_id = $1 ORDER BY created_at ASC`,
        [empId],
      );
      return ok(res, { employeeId: empId, items: rows.rows });
    }
    const chkToggle = path.match(/^\/api\/v1\/platform\/hr\/employees\/([^/]+)\/checklist\/([^/]+)$/);
    if (method === "PATCH" && chkToggle) {
      const r = await toggleOnboardingChecklistItem(db, {
        employeeId: decodeURIComponent(chkToggle[1]),
        itemId: decodeURIComponent(chkToggle[2]),
        isCompleted: Boolean(body.isCompleted),
        evidenceNote: body.evidenceNote,
        evidenceRef: body.evidenceRef,
        actorUserId: session.userId,
        actorRole: session.role,
      });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }
    const empSeparate = path.match(/^\/api\/v1\/platform\/hr\/employees\/([^/]+)\/separate$/);
    if (method === "POST" && empSeparate) {
      const r = await separateEmployee(db, {
        employeeId: decodeURIComponent(empSeparate[1]),
        reason: body.reason,
        actorUserId: session.userId,
        actorRole: session.role,
      });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }
    if (method === "GET" && path === "/api/v1/platform/hr/notifications") {
      const recipient = req.query?.email ? String(req.query.email).toLowerCase() : null;
      const rows = await db.query(
        `SELECT id, recipient_email AS "recipientEmail", recipient_name AS "recipientName",
                stage, entity_id AS "entityId", subject, body_text AS "bodyText",
                delivery_status AS "deliveryStatus", provider, created_at AS "createdAt"
         FROM hr_email_notifications
         WHERE ($1::text IS NULL OR recipient_email = $1)
         ORDER BY created_at DESC LIMIT 100`,
        [recipient],
      );
      return ok(res, { notifications: rows.rows });
    }

    // ── D1-07 Credentials, Privileges, Review Tasks & Letters ──────────────
    if (method === "POST" && path === "/api/v1/platform/hr/credentials") {
      const r = await addEmployeeCredential(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    if (method === "GET" && path === "/api/v1/platform/hr/credentials") {
      const empId = req.query?.employeeId ? String(req.query.employeeId) : null;
      const rows = await db.query(
        `SELECT id, employee_id AS "employeeId", credential_type AS "credentialType",
                license_number AS "licenseNumber", issuing_authority AS "issuingAuthority",
                issued_date AS "issuedDate", expiry_date AS "expiryDate", document_ref AS "documentRef",
                verification_status AS "verificationStatus", submitted_by AS "submittedBy",
                verified_by AS "verifiedBy", verified_at AS "verifiedAt"
         FROM hr_employee_credentials
         WHERE ($1::text IS NULL OR employee_id = $1)
         ORDER BY created_at DESC`,
        [empId],
      );
      return ok(res, { credentials: rows.rows });
    }
    const credVerify = path.match(/^\/api\/v1\/platform\/hr\/credentials\/([^/]+)\/verify$/);
    if (method === "POST" && credVerify) {
      const r = await verifyEmployeeCredential(db, {
        credentialId: decodeURIComponent(credVerify[1]),
        decision: body.decision || "Verified",
        rejectionReason: body.rejectionReason,
        approverUserId: session.userId,
        approverRole: session.role,
      });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }
    if (method === "POST" && path === "/api/v1/platform/hr/privileges") {
      const r = await grantClinicalPrivilege(db, { ...body, approverUserId: session.userId, approverRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    if (method === "POST" && path === "/api/v1/platform/hr/privileges/check") {
      if (!body.employeeId || !body.privilegeCode) return fail(res, "VALIDATION_ERROR", "employeeId and privilegeCode are required.");
      const d = await evaluateClinicalActionAuthorization(db, { employeeId: body.employeeId, privilegeCode: body.privilegeCode });
      return d.allowed ? ok(res, d) : fail(res, "FORBIDDEN", d.reason);
    }
    if (method === "POST" && path === "/api/v1/platform/hr/credentials/scan-expiry") {
      const r = await scanAndCreateExpiryReviewTasks(db, { actorUserId: session.userId, actorRole: session.role });
      return ok(res, r.data);
    }
    if (method === "GET" && path === "/api/v1/platform/hr/review-tasks") {
      const rows = await db.query(
        `SELECT id, employee_id AS "employeeId", credential_id AS "credentialId",
                task_type AS "taskType", due_date AS "dueDate", status, assigned_role AS "assignedRole",
                created_at AS "createdAt"
         FROM hr_credential_review_tasks ORDER BY created_at DESC LIMIT 100`,
      );
      return ok(res, { tasks: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/letters") {
      const r = await issueAppointmentLetter(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }

    // ── D1-08 Rosters, Attendance & Shift Swaps ────────────────────────────
    if (method === "GET" && path === "/api/v1/platform/hr/rosters") {
      const empId = req.query?.employeeId ? String(req.query.employeeId) : null;
      const rows = await db.query(
        `SELECT id, employee_id AS "employeeId", branch_id AS "branchId", department_id AS "departmentId",
                location_name AS "locationName", role_code AS "roleCode", shift_type AS "shiftType",
                starts_at AS "startsAt", ends_at AS "endsAt", collision_warning AS "collisionWarning",
                rest_warning AS "restWarning", warning_details AS "warningDetails",
                manager_override_by AS "managerOverrideBy", published_event_key AS "publishedEventKey", status
         FROM hr_shift_rosters WHERE ($1::text IS NULL OR employee_id = $1) ORDER BY starts_at DESC LIMIT 100`,
        [empId],
      );
      return ok(res, { rosters: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/rosters") {
      const r = await createShiftRoster(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    const rstPub = path.match(/^\/api\/v1\/platform\/hr\/rosters\/([^/]+)\/publish$/);
    if (method === "POST" && rstPub) {
      const r = await publishRosterAvailability(db, { rosterId: decodeURIComponent(rstPub[1]), actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }
    if (method === "GET" && path === "/api/v1/platform/hr/attendance") {
      const empId = req.query?.employeeId ? String(req.query.employeeId) : null;
      const rows = await db.query(
        `SELECT id, employee_id AS "employeeId", roster_id AS "rosterId", work_date AS "workDate",
                clock_in AS "clockIn", clock_out AS "clockOut", total_minutes AS "totalMinutes",
                overtime_minutes AS "overtimeMinutes", status
         FROM hr_attendance_logs WHERE ($1::text IS NULL OR employee_id = $1) ORDER BY created_at DESC LIMIT 100`,
        [empId],
      );
      return ok(res, { attendance: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/attendance") {
      const r = await recordAttendance(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    if (method === "GET" && path === "/api/v1/platform/hr/swaps") {
      const rows = await db.query(
        `SELECT id, roster_id AS "rosterId", requester_employee_id AS "requesterEmployeeId",
                target_employee_id AS "targetEmployeeId", reason, status, approved_by AS "approvedBy"
         FROM hr_shift_swaps ORDER BY created_at DESC LIMIT 100`,
      );
      return ok(res, { swaps: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/swaps") {
      const r = await requestShiftSwap(db, { ...body, actorUserId: session.userId });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    const swpApprove = path.match(/^\/api\/v1\/platform\/hr\/swaps\/([^/]+)\/approve$/);
    if (method === "POST" && swpApprove) {
      const r = await approveShiftSwap(db, { swapId: decodeURIComponent(swpApprove[1]), approverUserId: session.userId, approverRole: session.role, decision: body.decision || "Approved" });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }

    // ── D1-09 Leave, Attendance Corrections & Versioned Payroll Inputs ─────
    if (method === "GET" && path === "/api/v1/platform/hr/leaves/balances") {
      const employeeId = req.query?.employeeId ? String(req.query.employeeId) : "";
      if (!employeeId) return fail(res, "VALIDATION_ERROR", "employeeId is required.");
      const year = req.query?.year ? Number(req.query.year) : new Date().getUTCFullYear();
      const r = await getOrInitLeaveBalances(db, { employeeId, year });
      return ok(res, r.data);
    }
    if (method === "GET" && path === "/api/v1/platform/hr/leaves") {
      const empId = req.query?.employeeId ? String(req.query.employeeId) : null;
      const rows = await db.query(
        `SELECT id, employee_id AS "employeeId", leave_type AS "leaveType", start_date AS "startDate",
                end_date AS "endDate", days::float AS days, reason, status,
                requested_by AS "requestedBy", approved_by AS "approvedBy"
         FROM hr_leave_requests WHERE ($1::text IS NULL OR employee_id = $1) ORDER BY created_at DESC LIMIT 100`,
        [empId],
      );
      return ok(res, { leaves: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/leaves") {
      const r = await submitLeaveRequest(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    const lvApprove = path.match(/^\/api\/v1\/platform\/hr\/leaves\/([^/]+)\/approve$/);
    if (method === "POST" && lvApprove) {
      const r = await approveLeaveRequest(db, { leaveRequestId: decodeURIComponent(lvApprove[1]), decision: body.decision || "Approved", approverUserId: session.userId, approverRole: session.role });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }
    if (method === "GET" && path === "/api/v1/platform/hr/attendance/corrections") {
      const rows = await db.query(
        `SELECT id, attendance_id AS "attendanceId", employee_id AS "employeeId",
                corrected_clock_in AS "correctedClockIn", corrected_clock_out AS "correctedClockOut",
                reason, status, requested_by AS "requestedBy", approved_by AS "approvedBy"
         FROM hr_attendance_corrections ORDER BY created_at DESC LIMIT 100`,
      );
      return ok(res, { corrections: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/attendance/corrections") {
      const r = await submitAttendanceCorrection(db, { ...body, actorUserId: session.userId });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    const acApprove = path.match(/^\/api\/v1\/platform\/hr\/attendance\/corrections\/([^/]+)\/approve$/);
    if (method === "POST" && acApprove) {
      const r = await approveAttendanceCorrection(db, { correctionId: decodeURIComponent(acApprove[1]), decision: body.decision || "Approved", approverUserId: session.userId, approverRole: session.role });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }
    if (method === "POST" && path === "/api/v1/platform/hr/salary-structures") {
      const r = await upsertSalaryStructure(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    if (method === "GET" && path === "/api/v1/platform/hr/payroll-inputs") {
      const empId = req.query?.employeeId ? String(req.query.employeeId) : null;
      const rows = await db.query(
        `SELECT id, employee_id AS "employeeId", pay_period AS "payPeriod", version,
                base_salary_cents AS "baseSalaryCents", overtime_minutes AS "overtimeMinutes",
                overtime_pay_cents AS "overtimePayCents", unpaid_leave_days::float AS "unpaidLeaveDays",
                unpaid_leave_deduction_cents AS "unpaidLeaveDeductionCents",
                allowances_cents AS "allowancesCents", deductions_cents AS "deductionsCents",
                net_pay_cents AS "netPayCents", is_active AS "isActive", status
         FROM hr_payroll_inputs WHERE ($1::text IS NULL OR employee_id = $1) ORDER BY created_at DESC LIMIT 100`,
        [empId],
      );
      return ok(res, { payrollInputs: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/hr/payroll-inputs") {
      const r = await generateVersionedPayrollInput(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }

    // ── Governance (D1-05) ─────────────────────────────────────────────────
    if (method === "GET" && path === "/api/v1/platform/governance/hierarchy") {
      const branchId = req.query?.branchId ? String(req.query.branchId) : null;
      const departmentId = req.query?.departmentId ? Number(req.query.departmentId) : null;
      return ok(res, await getLocationHierarchy(db, { branchId, departmentId }));
    }
    if (method === "GET" && path === "/api/v1/platform/governance/role-matrix") {
      return ok(res, { tiers: ADMIN_TIER_RIGHTS });
    }
    if (method === "POST" && path === "/api/v1/platform/governance/settings") {
      const { scopeType, scopeId, settingKey, settingValue, changeReason } = body;
      const action = scopeType === "platform" ? "platform_setting" : "hospital_setting";
      const actorScope = await loadMembershipScope(db, session.userId);
      const gov = evaluateGovernanceAction({
        actorRole: session.role,
        actorBranchIds: actorScope.branchIds,
        actorDepartmentIds: actorScope.departmentIds,
        action,
        target: { departmentId: scopeType === "department" ? Number(scopeId) : null },
      });
      if (!gov.allowed) return fail(res, "FORBIDDEN", gov.reason);
      const r = await upsertVersionedSetting(db, { scopeType, scopeId, settingKey, settingValue, changeReason, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    const setHist = path.match(/^\/api\/v1\/platform\/governance\/settings\/([^/]+)\/history$/);
    if (method === "GET" && setHist) {
      const key = decodeURIComponent(setHist[1]);
      const rows = await db.query(
        `SELECT id, scope_type AS "scopeType", scope_id AS "scopeId", setting_key AS "settingKey",
                setting_value AS "settingValue", version, is_active AS "isActive",
                change_reason AS "changeReason", updated_by AS "updatedBy", created_at AS "createdAt"
         FROM versioned_settings WHERE setting_key = $1 ORDER BY version DESC LIMIT 50`,
        [key],
      );
      return ok(res, { key, versions: rows.rows });
    }
    if (method === "POST" && path === "/api/v1/platform/governance/overrides") {
      const actorScope = await loadMembershipScope(db, session.userId);
      const gov = evaluateGovernanceAction({
        actorRole: session.role,
        actorBranchIds: actorScope.branchIds,
        actorDepartmentIds: actorScope.departmentIds,
        action: "facility_override",
        target: { branchId: body.branchId || null, departmentId: body.departmentId || null },
      });
      if (!gov.allowed) return fail(res, "FORBIDDEN", gov.reason);
      const r = await createFacilityOverride(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    if (method === "POST" && path === "/api/v1/platform/governance/catalogue") {
      const r = await proposeServiceCatalogueItem(db, { ...body, actorUserId: session.userId, actorRole: session.role });
      return r.ok ? ok(res, r.data, 201) : fail(res, r.code, r.error);
    }
    const catApprove = path.match(/^\/api\/v1\/platform\/governance\/catalogue\/([^/]+)\/approve$/);
    if (method === "POST" && catApprove) {
      const gov = evaluateGovernanceAction({ actorRole: session.role, action: "approve_catalogue" });
      if (!gov.allowed) return fail(res, "FORBIDDEN", gov.reason);
      const r = await approveServiceCatalogueItem(db, { itemId: decodeURIComponent(catApprove[1]), approverUserId: session.userId, approverRole: session.role });
      return r.ok ? ok(res, r.data) : fail(res, r.code, r.error);
    }

    // ── Break-Glass (D1-04) ────────────────────────────────────────────────
    if (method === "POST" && path === "/api/v1/platform/emergency-access/grant") {
      const cleanReason = String(body.reason || "").trim();
      if (!body.patientId || cleanReason.length < 8) {
        return fail(res, "VALIDATION_ERROR", "patientId and a reason of at least 8 characters are required.");
      }
      const mins = Math.max(5, Math.min(120, Number(body.durationMinutes) || 30));
      const grantId = `EMG-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const inserted = await db.query(
        `INSERT INTO emergency_access_grants (id, user_id, user_role, patient_id, branch_id, reason, expires_at, review_status)
         VALUES ($1,$2,$3,$4,$5,$6,NOW() + ($7 || ' minutes')::interval,'PendingReview')
         RETURNING id, user_id AS "userId", user_role AS "userRole", patient_id AS "patientId",
                   branch_id AS "branchId", reason, granted_at AS "grantedAt", expires_at AS "expiresAt",
                   revoked_at AS "revokedAt", reviewed_by AS "reviewedBy", review_status AS "reviewStatus",
                   review_notes AS "reviewNotes"`,
        [grantId, session.userId, session.role, String(body.patientId).trim(), body.branchId || "BRN-001", cleanReason, String(mins)],
      );
      return ok(res, inserted.rows[0], 201);
    }
    if (method === "GET" && path === "/api/v1/platform/emergency-access/review-queue") {
      if (!AUDIT_READ_ROLES.has(session.role)) return fail(res, "FORBIDDEN", "Audit review access required.");
      const rows = await db.query(
        `SELECT id, user_id AS "userId", user_role AS "userRole", patient_id AS "patientId",
                branch_id AS "branchId", reason, granted_at AS "grantedAt", expires_at AS "expiresAt",
                revoked_at AS "revokedAt", reviewed_by AS "reviewedBy", review_status AS "reviewStatus",
                review_notes AS "reviewNotes"
         FROM emergency_access_grants ORDER BY granted_at DESC LIMIT 100`,
      );
      return ok(res, { grants: rows.rows });
    }
    const emReview = path.match(/^\/api\/v1\/platform\/emergency-access\/([^/]+)\/review$/);
    if (method === "POST" && emReview) {
      if (!AUDIT_READ_ROLES.has(session.role)) return fail(res, "FORBIDDEN", "Audit review access required.");
      const grantId = decodeURIComponent(emReview[1]);
      const found = await db.query(`SELECT id, user_id FROM emergency_access_grants WHERE id = $1 LIMIT 1`, [grantId]);
      if (found.rowCount === 0) return fail(res, "NOT_FOUND", "Emergency grant not found.");
      if (found.rows[0].user_id === session.userId) return fail(res, "FORBIDDEN", "Self-review of break-glass grants is prohibited.");
      const status = ["Approved", "Flagged", "Rejected"].includes(body.reviewStatus) ? body.reviewStatus : "Approved";
      const updated = await db.query(
        `UPDATE emergency_access_grants
         SET review_status = $1, reviewed_by = $2, reviewed_at = NOW(), review_notes = $3,
             revoked_at = CASE WHEN $1 IN ('Flagged','Rejected') THEN NOW() ELSE revoked_at END
         WHERE id = $4
         RETURNING id, user_id AS "userId", user_role AS "userRole", patient_id AS "patientId",
                   branch_id AS "branchId", reason, granted_at AS "grantedAt", expires_at AS "expiresAt",
                   revoked_at AS "revokedAt", reviewed_by AS "reviewedBy", review_status AS "reviewStatus",
                   review_notes AS "reviewNotes"`,
        [status, session.userId, String(body.reviewNotes || ""), grantId],
      );
      return ok(res, updated.rows[0]);
    }

    return fail(res, "NOT_FOUND", `Route not found: ${method} ${path}`);
  } catch (err) {
    return fail(res, "INTERNAL_ERROR", err.message);
  }
}
