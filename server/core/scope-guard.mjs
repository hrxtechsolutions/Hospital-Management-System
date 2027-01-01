import crypto from "node:crypto";
import { evaluateAccess } from "../../shared/rbac/access-policy.ts";

/**
 * Resources classified as clinical PHI/records where administrative roles
 * (Admin / SuperAdmin) are DENIED ambient access without an active, audited
 * reason- and time-limited break-glass emergency grant.
 */
export const CLINICAL_RESTRICTED_RESOURCES = new Set([
  "consultations",
  "medical_records",
  "medical_history",
  "diagnoses",
  "prescriptions",
  "clinical_notes",
  "treatment_plans",
  "allergies",
  "vital_signs",
  "lab_results",
  "radiology_reports",
  "medication_administration",
]);

export const ADMIN_GOVERNANCE_ROLES = new Set(["Admin", "SuperAdmin"]);
export const DEFAULT_BREAK_GLASS_MINUTES = 30;
export const MAX_BREAK_GLASS_MINUTES = 120;

export async function loadActorScope(db, userId, activeRole) {
  const scope = {
    userId,
    role: activeRole,
    roles: [activeRole],
    branchIds: [],
    departmentIds: [],
    assignedLocations: [],
    assignedPatientIds: [],
    patientId: null,
  };

  try {
    const bm = await db.query(
      `SELECT branch_id, department_id, ward_name FROM branch_memberships
       WHERE user_id = $1 AND status = 'Active'`,
      [userId],
    );
    for (const r of bm.rows) {
      if (r.branch_id && !scope.branchIds.includes(r.branch_id)) scope.branchIds.push(r.branch_id);
      if (r.department_id != null && !scope.departmentIds.includes(Number(r.department_id))) {
        scope.departmentIds.push(Number(r.department_id));
      }
      if (r.ward_name && !scope.assignedLocations.includes(r.ward_name)) {
        scope.assignedLocations.push(r.ward_name);
      }
    }
  } catch {
    // Table may be empty in early dev setups.
  }

  try {
    const sa = await db.query(
      `SELECT branch_id, department_id, location_name FROM staff_assignments
       WHERE user_id = $1 AND status = 'Active' AND (ends_at IS NULL OR ends_at > NOW())`,
      [userId],
    );
    for (const r of sa.rows) {
      if (r.branch_id && !scope.branchIds.includes(r.branch_id)) scope.branchIds.push(r.branch_id);
      if (r.department_id != null && !scope.departmentIds.includes(Number(r.department_id))) {
        scope.departmentIds.push(Number(r.department_id));
      }
      if (r.location_name && !scope.assignedLocations.includes(r.location_name)) {
        scope.assignedLocations.push(r.location_name);
      }
    }
  } catch {
    // Non-fatal fallback.
  }

  try {
    const cr = await db.query(
      `SELECT patient_id FROM care_relationships
       WHERE user_id = $1 AND status = 'Active' AND (ends_at IS NULL OR ends_at > NOW())`,
      [userId],
    );
    scope.assignedPatientIds = cr.rows.map((r) => r.patient_id);
  } catch {
    // Non-fatal fallback.
  }

  if (activeRole === "Patient") {
    try {
      const p = await db.query(
        `SELECT id FROM patients WHERE LOWER(email) = (SELECT LOWER(email) FROM users WHERE id = $1 LIMIT 1) LIMIT 1`,
        [userId],
      );
      if (p.rowCount > 0) scope.patientId = p.rows[0].id;
    } catch {
      // Non-fatal fallback.
    }
  }

  return scope;
}

export async function hasActiveEmergencyAccess(db, { userId, patientId, branchId = null }) {
  if (!userId || !patientId) return null;
  const res = await db.query(
    `SELECT id, reason, branch_id, expires_at
     FROM emergency_access_grants
     WHERE user_id = $1
       AND patient_id = $2
       AND revoked_at IS NULL
       AND expires_at > NOW()
       AND ($3::text IS NULL OR branch_id = $3)
     ORDER BY expires_at DESC
     LIMIT 1`,
    [userId, patientId, branchId],
  );
  return res.rowCount > 0 ? res.rows[0] : null;
}

/**
 * Unified server-side scope evaluator enforcing:
 *   1. Default-deny RBAC (`shared/rbac`)
 *   2. Branch membership isolation
 *   3. Department / ward / assignment scope
 *   4. Patient ownership & care-relationship checks
 *   5. No ambient clinical access for Admin / SuperAdmin (unless active break-glass grant)
 */
export function evaluateScopedRequest({
  actorScope,
  resource,
  action,
  target = {},
  emergencyGrant = null,
}) {
  if (!actorScope?.userId || !actorScope?.role) {
    return { allowed: false, reason: "Unauthenticated actor scope", code: "UNAUTHORIZED" };
  }

  // 1. Block cross-branch access strictly (even on guessed IDs)
  if (
    target.branchId &&
    Array.isArray(actorScope.branchIds) &&
    actorScope.branchIds.length > 0 &&
    !actorScope.branchIds.includes(target.branchId) &&
    !emergencyGrant
  ) {
    return {
      allowed: false,
      reason: `Cross-branch access denied for branch "${target.branchId}"`,
      code: "FORBIDDEN",
    };
  }

  // 2. Deny ambient clinical access to Admin / SuperAdmin without active break-glass
  if (
    ADMIN_GOVERNANCE_ROLES.has(actorScope.role) &&
    CLINICAL_RESTRICTED_RESOURCES.has(resource) &&
    action !== "audit"
  ) {
    if (emergencyGrant && new Date(emergencyGrant.expires_at).getTime() > Date.now()) {
      if (action === "read") {
        return {
          allowed: true,
          reason: `Break-glass emergency access granted (${emergencyGrant.id})`,
          emergencyGrantId: emergencyGrant.id,
          breakGlass: true,
        };
      }
      return {
        allowed: false,
        reason: "Break-glass grants allow audited read-only clinical access only.",
        code: "FORBIDDEN",
      };
    }
    return {
      allowed: false,
      reason: "Ambient clinical access is denied to administrative roles. Submit a reason-limited break-glass request.",
      code: "FORBIDDEN",
    };
  }

  // 3. For active break-glass read on clinical records by any authorized clinician
  if (
    emergencyGrant &&
    new Date(emergencyGrant.expires_at).getTime() > Date.now() &&
    action === "read" &&
    CLINICAL_RESTRICTED_RESOURCES.has(resource)
  ) {
    return {
      allowed: true,
      reason: `Break-glass emergency access granted (${emergencyGrant.id})`,
      emergencyGrantId: emergencyGrant.id,
      breakGlass: true,
    };
  }

  // 4. Canonical shared/rbac default-deny evaluation
  const decision = evaluateAccess(
    {
      userId: actorScope.userId,
      roles: actorScope.roles || [actorScope.role],
      hospitalId: "HOSP-1",
      branchIds: actorScope.branchIds || [],
      departmentIds: actorScope.departmentIds || [],
      assignedLocations: actorScope.assignedLocations || [],
      assignedPatientIds: actorScope.assignedPatientIds || [],
      patientId: actorScope.patientId || undefined,
    },
    resource,
    action,
    {
      branchId: target.branchId,
      departmentId: target.departmentId,
      location: target.location || target.wardName,
      patientId: target.patientId,
      isSignedClinicalRecord: target.isSignedClinicalRecord,
      requestedByUserId: target.requestedByUserId,
    },
  );

  return {
    allowed: decision.allowed,
    reason: decision.reason,
    matchedScope: decision.matchedScope,
    code: decision.allowed ? "OK" : "FORBIDDEN",
  };
}

export async function grantEmergencyAccess(
  db,
  { userId, userRole, patientId, branchId = "BRN-001", reason, durationMinutes = DEFAULT_BREAK_GLASS_MINUTES, requestId = null },
) {
  const cleanReason = String(reason || "").trim();
  if (!patientId || cleanReason.length < 10) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "patientId and an explicit clinical reason (min 10 characters) are required.",
    };
  }

  const clampedMinutes = Math.min(
    MAX_BREAK_GLASS_MINUTES,
    Math.max(5, Number(durationMinutes) || DEFAULT_BREAK_GLASS_MINUTES),
  );
  const id = `EMG-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const expiresAt = new Date(Date.now() + clampedMinutes * 60_000);

  await db.query(
    `INSERT INTO emergency_access_grants (id, user_id, user_role, patient_id, branch_id, reason, expires_at, review_status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'Pending')`,
    [id, userId, userRole, String(patientId).trim(), branchId, cleanReason, expiresAt.toISOString()],
  );

  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, branch_id, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,$4,'emergency_access',$5,'break_glass_granted',$6::jsonb)`,
      [
        requestId,
        userId,
        userRole,
        branchId,
        id,
        JSON.stringify({ patientId, reason: cleanReason, durationMinutes: clampedMinutes, expiresAt: expiresAt.toISOString() }),
      ],
    )
    .catch(() => {});

  return { ok: true, data: { id, patientId, branchId, expiresAt: expiresAt.toISOString(), durationMinutes: clampedMinutes, reviewStatus: "Pending" } };
}

export async function reviewEmergencyAccess(
  db,
  { grantId, reviewerUserId, reviewerRole, reviewStatus, reviewNotes = "", requestId = null },
) {
  if (!["Approved", "Flagged"].includes(reviewStatus)) {
    return { ok: false, code: "VALIDATION_ERROR", error: "reviewStatus must be Approved or Flagged." };
  }

  const found = await db.query(`SELECT id, user_id, branch_id, patient_id FROM emergency_access_grants WHERE id = $1 LIMIT 1`, [grantId]);
  if (found.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Emergency access grant not found." };

  const grant = found.rows[0];
  if (grant.user_id === reviewerUserId) {
    return { ok: false, code: "FORBIDDEN", error: "Self-review of your own break-glass grant is prohibited." };
  }

  await db.query(
    `UPDATE emergency_access_grants
     SET reviewed_by = $1,
         reviewed_at = NOW(),
         review_status = $2,
         review_notes = $3,
         revoked_at = CASE WHEN $2 = 'Flagged' THEN NOW() ELSE revoked_at END
     WHERE id = $4`,
    [reviewerUserId, reviewStatus, String(reviewNotes || "").trim(), grantId],
  );

  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, branch_id, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,$4,'emergency_access',$5,'break_glass_reviewed',$6::jsonb)`,
      [requestId, reviewerUserId, reviewerRole, grant.branch_id, grantId, JSON.stringify({ reviewStatus, patientId: grant.patient_id })],
    )
    .catch(() => {});

  return { ok: true, data: { id: grantId, reviewStatus, revokedOnFlag: reviewStatus === "Flagged" } };
}

/**
 * Filters real-time SSE events so connected clients only receive events
 * within their authorized branch / patient scope.
 */
export function canReceiveScopedEvent(actorScope, envelope) {
  if (!actorScope) return false;
  if (!envelope || typeof envelope !== "object") return false;

  const eventBranch = envelope.payload?.branchId || envelope.branchId || null;
  if (
    eventBranch &&
    Array.isArray(actorScope.branchIds) &&
    actorScope.branchIds.length > 0 &&
    !actorScope.branchIds.includes(eventBranch)
  ) {
    return false;
  }

  if (actorScope.role === "Patient") {
    const eventPatient = envelope.payload?.patientId || (String(envelope.entityId || "").startsWith("PAT-") ? envelope.entityId : null);
    if (eventPatient && eventPatient !== actorScope.patientId) {
      return false;
    }
  }

  return true;
}
