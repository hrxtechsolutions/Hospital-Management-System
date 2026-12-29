import type { Role } from "./roles.ts";
import type { Resource } from "./resources.ts";
import type { AccessAction } from "./actions.ts";
import type { AccessScope } from "./scopes.ts";
import type { AccessContext, AccessDecision, ResourceContext } from "./access-context.ts";
import { PERMISSION_MATRIX } from "./permission-matrix.ts";
import { LOCATIONS_BY_ROLE } from "./locations.ts";

const DENY = (reason: string): AccessDecision => ({ allowed: false, reason });

function scopeMatches(
  scope: AccessScope,
  ctx: AccessContext,
  target: ResourceContext,
): { ok: boolean; reason: string } {
  switch (scope) {
    case "platform":
      return { ok: true, reason: "Platform scope granted" };

    case "hospital":
      if (target.hospitalId && target.hospitalId !== ctx.hospitalId) {
        return { ok: false, reason: "Cross-hospital access denied" };
      }
      return { ok: true, reason: "Hospital scope matched" };

    case "branch":
      if (target.hospitalId && target.hospitalId !== ctx.hospitalId) {
        return { ok: false, reason: "Cross-hospital access denied" };
      }
      if (target.branchId && (!ctx.branchId || target.branchId !== ctx.branchId)) {
        return { ok: false, reason: "Cross-branch access denied" };
      }
      return { ok: true, reason: "Branch scope matched" };

    case "department":
      if (
        target.departmentId &&
        (!ctx.departmentIds || !ctx.departmentIds.includes(target.departmentId))
      ) {
        return { ok: false, reason: "Not assigned to target department" };
      }
      return { ok: true, reason: "Department scope matched" };

    case "location":
      if (
        target.location &&
        (!ctx.assignedLocations || !ctx.assignedLocations.includes(target.location))
      ) {
        return { ok: false, reason: "Staff not assigned to target location" };
      }
      return { ok: true, reason: "Location scope matched" };

    case "assigned":
      if (!target.patientId) {
        return { ok: false, reason: "Patient context required for assigned scope" };
      }
      if (!ctx.assignedPatientIds || !ctx.assignedPatientIds.includes(target.patientId)) {
        return { ok: false, reason: "Patient is not in authorized care relationship" };
      }
      return { ok: true, reason: "Assigned patient scope matched" };

    case "own":
      if (!target.patientId || !ctx.patientId || target.patientId !== ctx.patientId) {
        return { ok: false, reason: "Patient ownership check failed" };
      }
      return { ok: true, reason: "Patient ownership matched" };
  }
}

/**
 * Default-deny authorization evaluator enforcing role permissions, scope,
 * patient isolation, self-approval separation, and signed clinical record integrity.
 */
export function evaluateAccess(
  ctx: AccessContext,
  resource: Resource,
  action: AccessAction,
  target: ResourceContext = {},
): AccessDecision {
  if (!ctx.userId || !ctx.roles.length) {
    return DENY("Unauthenticated or missing roles");
  }

  // Signed clinical records must never be deleted via ordinary delete
  if (action === "delete" && target.isSignedClinicalRecord) {
    return DENY("Signed clinical records cannot be deleted; submit an amendment instead");
  }

  // Prevent self-approval / self-rejection
  if (
    (action === "approve" || action === "reject") &&
    target.requestedByUserId &&
    target.requestedByUserId === ctx.userId
  ) {
    return DENY("Self-approval is prohibited");
  }

  let lastReason = `No permission for ${resource}:${action}`;
  for (const role of ctx.roles) {
    const perms = PERMISSION_MATRIX[role] ?? [];
    for (const perm of perms) {
      if (perm.resource === resource && perm.action === action) {
        const result = scopeMatches(perm.scope, ctx, target);
        if (result.ok) {
          return {
            allowed: true,
            reason: result.reason,
            matchedRole: role,
            matchedScope: perm.scope,
          };
        }
        lastReason = result.reason;
      }
    }
  }

  return DENY(lastReason);
}

/** Simple role-level permission check (for UI visibility hints only; never rely on frontend alone). */
export function canAccess(role: Role, resource: Resource, action: AccessAction): boolean {
  const perms = PERMISSION_MATRIX[role] ?? [];
  return perms.some((perm) => perm.resource === resource && perm.action === action);
}

/** Checks role eligibility for a location. */
export function canAccessLocation(role: Role, location: string): boolean {
  const eligible = LOCATIONS_BY_ROLE[role];
  return Array.isArray(eligible) && eligible.includes(location);
}

/** Checks BOTH role eligibility AND individual staff location assignment. */
export function evaluateLocationAccess(ctx: AccessContext, location: string): AccessDecision {
  const eligibleRole = ctx.roles.find((r) => canAccessLocation(r, location));
  if (!eligibleRole) {
    return DENY(`Role(s) not eligible for location: ${location}`);
  }
  if (ctx.roles.includes("SuperAdmin")) {
    return { allowed: true, reason: "SuperAdmin eligibility", matchedRole: "SuperAdmin", matchedScope: "platform" };
  }
  if (!ctx.assignedLocations || !ctx.assignedLocations.includes(location)) {
    return DENY(`User is not individually assigned to location: ${location}`);
  }
  return { allowed: true, reason: "Eligible and individually assigned", matchedRole: eligibleRole, matchedScope: "location" };
}

export function listResourcesForRole(role: Role): Resource[] {
  const perms = PERMISSION_MATRIX[role] ?? [];
  return [...new Set(perms.map((perm) => perm.resource))];
}
