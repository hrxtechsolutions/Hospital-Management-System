import crypto from "node:crypto";

/**
 * Explicit separation of administrative governance rights across:
 *   - SuperAdmin     (platform-wide orgs, hospitals, global settings, policies, role grants)
 *   - Admin          (hospital/branch governance, facility overrides, service proposals)
 *   - DepartmentHead (HOD — strictly scoped to assigned department(s); NO unassigned charts!)
 */
export const ADMIN_TIER_RIGHTS = Object.freeze({
  SuperAdmin: Object.freeze({
    tier: "platform",
    canManageOrganizations: true,
    canManagePlatformSettings: true,
    canGrantSuperAdmin: true,
    canManageFacilityOverrides: true,
    canApproveServiceCatalogue: true,
    canReadUnassignedCharts: false, // Even SuperAdmin has no ambient clinical PHI access
  }),
  Admin: Object.freeze({
    tier: "hospital",
    canManageOrganizations: false,
    canManagePlatformSettings: false,
    canGrantSuperAdmin: false,
    canManageFacilityOverrides: true,
    canApproveServiceCatalogue: true,
    canReadUnassignedCharts: false,
  }),
  DepartmentHead: Object.freeze({
    tier: "department",
    canManageOrganizations: false,
    canManagePlatformSettings: false,
    canGrantSuperAdmin: false,
    canManageFacilityOverrides: false,
    canApproveServiceCatalogue: false,
    canReadUnassignedCharts: false,
  }),
});

export function evaluateGovernanceAction({
  actorRole,
  actorBranchIds = [],
  actorDepartmentIds = [],
  action,
  target = {},
}) {
  const rights = ADMIN_TIER_RIGHTS[actorRole];
  if (!rights) {
    return { allowed: false, reason: `Role "${actorRole}" does not hold governance rights.` };
  }

  // Enforce HOD strict department isolation (no unassigned charts or departments)
  if (actorRole === "DepartmentHead") {
    if (
      target.departmentId != null &&
      !actorDepartmentIds.includes(Number(target.departmentId))
    ) {
      return {
        allowed: false,
        reason: `HOD cannot access unassigned department ${target.departmentId} or its charts.`,
      };
    }
    if (action === "read_chart" && target.departmentId == null) {
      return {
        allowed: false,
        reason: "Department context is required for HOD chart reads.",
      };
    }
  }

  // Prevent Hospital Admin from escalating to SuperAdmin or mutating platform scope
  if (action === "manage_org" && !rights.canManageOrganizations) {
    return { allowed: false, reason: `${actorRole} cannot manage platform organizations or hospitals.` };
  }
  if (action === "platform_setting" && !rights.canManagePlatformSettings) {
    return { allowed: false, reason: `${actorRole} cannot modify platform-level settings.` };
  }
  if (action === "grant_role" && target.targetRole === "SuperAdmin" && !rights.canGrantSuperAdmin) {
    return { allowed: false, reason: `${actorRole} cannot grant the SuperAdmin role.` };
  }
  if (action === "facility_override") {
    if (!rights.canManageFacilityOverrides) {
      return { allowed: false, reason: `${actorRole} cannot create facility policy overrides.` };
    }
    if (
      actorRole === "Admin" &&
      target.branchId &&
      actorBranchIds.length > 0 &&
      !actorBranchIds.includes(target.branchId)
    ) {
      return { allowed: false, reason: `Hospital Admin cannot override policies for unassigned branch "${target.branchId}".` };
    }
  }
  if (action === "approve_catalogue" && !rights.canApproveServiceCatalogue) {
    return { allowed: false, reason: `${actorRole} cannot approve service catalogue items.` };
  }
  if (action === "read_chart" && (actorRole === "SuperAdmin" || actorRole === "Admin")) {
    return { allowed: false, reason: "Administrative roles do not have ambient clinical chart access." };
  }

  return { allowed: true, reason: `Authorized under ${rights.tier} tier (${actorRole}).` };
}

/**
 * Inserts a new versioned setting row and deactivates the previous active version.
 */
export async function upsertVersionedSetting(
  db,
  { scopeType, scopeId, settingKey, settingValue, changeReason, actorUserId = "system", actorRole = "Admin", requestId = null },
) {
  const cleanKey = String(settingKey || "").trim();
  const cleanReason = String(changeReason || "").trim();
  if (!scopeType || !scopeId || !cleanKey || cleanReason.length < 5) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "scopeType, scopeId, settingKey, and changeReason (min 5 chars) are required.",
    };
  }

  const maxRes = await db.query(
    `SELECT COALESCE(MAX(version), 0)::int AS max_ver
     FROM versioned_settings
     WHERE scope_type = $1 AND scope_id = $2 AND setting_key = $3`,
    [scopeType, scopeId, cleanKey],
  );
  const nextVersion = maxRes.rows[0].max_ver + 1;

  await db.query(
    `UPDATE versioned_settings
     SET is_active = FALSE
     WHERE scope_type = $1 AND scope_id = $2 AND setting_key = $3 AND is_active = TRUE`,
    [scopeType, scopeId, cleanKey],
  );

  const inserted = await db.query(
    `INSERT INTO versioned_settings (scope_type, scope_id, setting_key, setting_value, version, is_active, change_reason, updated_by)
     VALUES ($1,$2,$3,$4::jsonb,$5,TRUE,$6,$7)
     RETURNING id, scope_type, scope_id, setting_key, setting_value, version, is_active, change_reason, updated_by, created_at`,
    [scopeType, scopeId, cleanKey, JSON.stringify(settingValue ?? {}), nextVersion, cleanReason, actorUserId],
  );

  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, branch_id, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,$4,'setting',$5,'setting_version_created',$6::jsonb)`,
      [
        requestId,
        actorUserId,
        actorRole,
        scopeType === "branch" ? scopeId : null,
        `${scopeType}:${scopeId}:${cleanKey}`,
        JSON.stringify({ version: nextVersion, changeReason: cleanReason }),
      ],
    )
    .catch(() => {});

  return { ok: true, data: inserted.rows[0] };
}

/**
 * Creates an auditable facility / department access policy override.
 */
export async function createFacilityOverride(
  db,
  { roleCode, resource, action, scope, branchId = null, departmentId = null, effect = "allow", reason, actorUserId = "system", actorRole = "Admin", requestId = null },
) {
  const cleanReason = String(reason || "").trim();
  if (!roleCode || !resource || !action || !scope || cleanReason.length < 8) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "roleCode, resource, action, scope, and reason (min 8 chars) are required.",
    };
  }

  const id = `POL-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const inserted = await db.query(
    `INSERT INTO access_policies (id, role_code, resource, action, scope, branch_id, department_id, effect, reason, is_active, created_by, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,$10,$10)
     RETURNING id, role_code, resource, action, scope, branch_id, department_id, effect, reason, is_active`,
    [id, roleCode, resource, action, scope, branchId, departmentId, effect, cleanReason, actorUserId],
  );

  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, branch_id, department_id, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,$4,$5,'access_policy',$6,'facility_override_created',$7::jsonb)`,
      [
        requestId,
        actorUserId,
        actorRole,
        branchId,
        departmentId,
        id,
        JSON.stringify({ roleCode, resource, action, scope, effect, reason: cleanReason }),
      ],
    )
    .catch(() => {});

  return { ok: true, data: inserted.rows[0] };
}

/**
 * Proposes a service catalogue entry (PendingApproval).
 */
export async function proposeServiceCatalogueItem(
  db,
  { name, departmentId = null, branchId = null, basePriceCents = 0, actorUserId = "system", actorRole = "Admin", requestId = null },
) {
  const cleanName = String(name || "").trim();
  if (!cleanName || Number(basePriceCents) < 0) {
    return { ok: false, code: "VALIDATION_ERROR", error: "Valid name and non-negative basePriceCents are required." };
  }
  const suffix = crypto.randomInt(1000, 9999);
  const id = `SVC-${crypto.randomBytes(2).toString("hex").toUpperCase()}${suffix}`;
  const code = `SRV-${suffix}`;

  const inserted = await db.query(
    `INSERT INTO service_catalogue (id, code, name, department_id, branch_id, base_price_cents, requires_approval, status, proposed_by)
     VALUES ($1,$2,$3,$4,$5,$6,TRUE,'PendingApproval',$7)
     RETURNING id, code, name, department_id, branch_id, base_price_cents, status, proposed_by`,
    [id, code, cleanName, departmentId, branchId, Math.round(Number(basePriceCents)), actorUserId],
  );

  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, branch_id, department_id, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,$4,$5,'service_catalogue',$6,'catalogue_proposed',$7::jsonb)`,
      [requestId, actorUserId, actorRole, branchId, departmentId, id, JSON.stringify({ name: cleanName, basePriceCents })],
    )
    .catch(() => {});

  return { ok: true, data: inserted.rows[0] };
}

/**
 * Approves a pending service catalogue item — prevents self-approval!
 */
export async function approveServiceCatalogueItem(
  db,
  { itemId, approverUserId, approverRole, requestId = null },
) {
  const found = await db.query(`SELECT id, branch_id, department_id, proposed_by, status FROM service_catalogue WHERE id = $1 LIMIT 1`, [itemId]);
  if (found.rowCount === 0) return { ok: false, code: "NOT_FOUND", error: "Service catalogue item not found." };
  const item = found.rows[0];

  if (item.proposed_by === approverUserId) {
    return { ok: false, code: "FORBIDDEN", error: "Self-approval of service catalogue items is prohibited." };
  }

  const updated = await db.query(
    `UPDATE service_catalogue SET status = 'Active', approved_by = $1, approved_at = NOW(), updated_at = NOW()
     WHERE id = $2 RETURNING id, code, name, status, approved_by, approved_at`,
    [approverUserId, itemId],
  );

  await db
    .query(
      `INSERT INTO audit_logs (request_id, actor_user_id, actor_role, branch_id, department_id, entity_type, entity_id, action, metadata)
       VALUES ($1,$2,$3,$4,$5,'service_catalogue',$6,'catalogue_approved',$7::jsonb)`,
      [requestId, approverUserId, approverRole, item.branch_id, item.department_id, itemId, JSON.stringify({ proposedBy: item.proposed_by })],
    )
    .catch(() => {});

  return { ok: true, data: updated.rows[0] };
}

/**
 * Returns real DB-backed organization -> hospital -> branch -> department hierarchy
 * (optional FK filter by branchId / departmentId) replacing static demo bucketing.
 */
export async function getLocationHierarchy(db, { branchId = null, departmentId = null } = {}) {
  const [orgs, hospitals, branches, departments] = await Promise.all([
    db.query(`SELECT id, code, name, status FROM organizations ORDER BY id`),
    db.query(`SELECT id, organization_id AS "organizationId", code, name, status FROM hospitals ORDER BY id`),
    branchId
      ? db.query(`SELECT id, hospital_id AS "hospitalId", code, name, city, status FROM branches WHERE id = $1 ORDER BY id`, [branchId])
      : db.query(`SELECT id, hospital_id AS "hospitalId", code, name, city, status FROM branches ORDER BY id`),
    departmentId != null
      ? db.query(`SELECT id, code, name, category_name AS "categoryName", status FROM departments WHERE id = $1 ORDER BY id`, [Number(departmentId)])
      : db.query(`SELECT id, code, name, category_name AS "categoryName", status FROM departments ORDER BY id`),
  ]);

  return {
    organizations: orgs.rows,
    hospitals: hospitals.rows,
    branches: branches.rows,
    departments: departments.rows,
  };
}
