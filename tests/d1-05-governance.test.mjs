import test from "node:test";
import assert from "node:assert/strict";

import {
  ADMIN_TIER_RIGHTS,
  evaluateGovernanceAction,
  upsertVersionedSetting,
  createFacilityOverride,
  proposeServiceCatalogueItem,
  approveServiceCatalogueItem,
} from "../server/core/governance-service.mjs";

test("SuperAdmin, Admin, and DepartmentHead rights are strictly separated", () => {
  assert.equal(ADMIN_TIER_RIGHTS.SuperAdmin.canManageOrganizations, true);
  assert.equal(ADMIN_TIER_RIGHTS.Admin.canManageOrganizations, false);
  assert.equal(ADMIN_TIER_RIGHTS.DepartmentHead.canApproveServiceCatalogue, false);

  // Hospital Admin cannot grant SuperAdmin or modify platform settings
  assert.equal(
    evaluateGovernanceAction({ actorRole: "Admin", action: "grant_role", target: { targetRole: "SuperAdmin" } }).allowed,
    false,
  );
  assert.equal(
    evaluateGovernanceAction({ actorRole: "Admin", action: "platform_setting" }).allowed,
    false,
  );
  assert.equal(
    evaluateGovernanceAction({ actorRole: "SuperAdmin", action: "platform_setting" }).allowed,
    true,
  );

  // Hospital Admin cannot override policy for an unassigned branch
  assert.equal(
    evaluateGovernanceAction({
      actorRole: "Admin",
      actorBranchIds: ["BRN-001"],
      action: "facility_override",
      target: { branchId: "BRN-002" },
    }).allowed,
    false,
  );

  // HOD cannot read unassigned charts or unassigned departments
  assert.equal(
    evaluateGovernanceAction({
      actorRole: "DepartmentHead",
      actorDepartmentIds: [1],
      action: "read_chart",
      target: { departmentId: 2 },
    }).allowed,
    false,
  );
  assert.equal(
    evaluateGovernanceAction({
      actorRole: "DepartmentHead",
      actorDepartmentIds: [1],
      action: "read_chart",
      target: { departmentId: 1 },
    }).allowed,
    true,
  );
  assert.equal(
    evaluateGovernanceAction({
      actorRole: "DepartmentHead",
      actorDepartmentIds: [1],
      action: "read_chart",
      target: {},
    }).allowed,
    false,
  );

  // Admin & SuperAdmin have no ambient clinical chart access
  assert.equal(evaluateGovernanceAction({ actorRole: "Admin", action: "read_chart" }).allowed, false);
  assert.equal(evaluateGovernanceAction({ actorRole: "SuperAdmin", action: "read_chart" }).allowed, false);
});

test("upsertVersionedSetting increments version, deactivates previous, and audits", async () => {
  const calls = [];
  const db = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("MAX(version)")) return { rowCount: 1, rows: [{ max_ver: 2 }] };
      if (sql.includes("INSERT INTO versioned_settings")) {
        return { rowCount: 1, rows: [{ version: params[4], is_active: true, setting_key: params[2] }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };

  const res = await upsertVersionedSetting(db, {
    scopeType: "branch",
    scopeId: "BRN-001",
    settingKey: "retention_days",
    settingValue: { days: 180 },
    changeReason: "Quarterly compliance review",
    actorUserId: "USR-T01",
    actorRole: "Admin",
  });
  assert.equal(res.ok, true);
  assert.equal(res.data.version, 3);
  assert.ok(calls.some((c) => c.sql.includes("SET is_active = FALSE")));
  assert.ok(calls.some((c) => c.sql.includes("INSERT INTO audit_logs")));
});

test("createFacilityOverride records auditable policy override", async () => {
  const calls = [];
  const db = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("INSERT INTO access_policies")) return { rowCount: 1, rows: [{ id: params[0], effect: params[7] }] };
      return { rowCount: 1, rows: [] };
    },
  };

  const res = await createFacilityOverride(db, {
    roleCode: "Nurse",
    resource: "pharmacy",
    action: "read",
    scope: "branch",
    branchId: "BRN-001",
    effect: "allow",
    reason: "Night shift emergency ward coverage approval",
    actorUserId: "USR-T01",
    actorRole: "Admin",
  });
  assert.equal(res.ok, true);
  assert.ok(res.data.id.startsWith("POL-"));
  assert.ok(calls.some((c) => c.sql.includes("facility_override_created")));
});

test("service catalogue governance blocks self-approval and audits approval", async () => {
  const db = {
    async query(sql) {
      if (sql.includes("INSERT INTO service_catalogue")) {
        return { rowCount: 1, rows: [{ id: "SVC-1", status: "PendingApproval", proposed_by: "USR-T01" }] };
      }
      if (sql.includes("SELECT id, branch_id")) {
        return { rowCount: 1, rows: [{ id: "SVC-1", branch_id: "BRN-001", department_id: 1, proposed_by: "USR-T01", status: "PendingApproval" }] };
      }
      if (sql.includes("UPDATE service_catalogue")) {
        return { rowCount: 1, rows: [{ id: "SVC-1", status: "Active", approved_by: "USR-SA1" }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };

  const proposed = await proposeServiceCatalogueItem(db, {
    name: "MRI Brain Contrast",
    departmentId: 1,
    branchId: "BRN-001",
    basePriceCents: 650000,
    actorUserId: "USR-T01",
    actorRole: "Admin",
  });
  assert.equal(proposed.ok, true);

  const selfApprove = await approveServiceCatalogueItem(db, {
    itemId: "SVC-1",
    approverUserId: "USR-T01",
    approverRole: "Admin",
  });
  assert.equal(selfApprove.ok, false);
  assert.equal(selfApprove.code, "FORBIDDEN");

  const peerApprove = await approveServiceCatalogueItem(db, {
    itemId: "SVC-1",
    approverUserId: "USR-SA1",
    approverRole: "SuperAdmin",
  });
  assert.equal(peerApprove.ok, true);
  assert.equal(peerApprove.data.status, "Active");
});
