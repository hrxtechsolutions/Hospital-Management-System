import { evaluateAccess, evaluateLocationAccess } from "../../shared/rbac/access-policy.ts";
import { sendError } from "./http.mjs";

/**
 * Attaches `req.auth` from the signed `hms_session` cookie when present.
 */
export function attachSession(verifySessionToken) {
  return (req, _res, next) => {
    const session = verifySessionToken(req.headers?.cookie);
    req.auth = session || null;
    next();
  };
}

/**
 * Rejects unauthenticated requests with a standard API v1 401 envelope.
 */
export function requireAuth() {
  return (req, res, next) => {
    if (!req.auth || !req.auth.role) {
      return sendError(res, "UNAUTHORIZED", "Authentication required.");
    }
    next();
  };
}

/**
 * Evaluates canonical `shared/rbac` policy before allowing access.
 */
export function requirePermission(resource, action, getContext = () => ({})) {
  return (req, res, next) => {
    if (!req.auth || !req.auth.role) {
      return sendError(res, "UNAUTHORIZED", "Authentication required.");
    }
    const extra = getContext(req) || {};
    const decision = evaluateAccess(
      {
        userId: req.auth.userId || req.auth.email || "unknown",
        roles: [req.auth.role],
        hospitalId: extra.hospitalId || "HOSP-1",
        branchIds: extra.branchIds || ["BRN-001"],
        departmentIds: extra.departmentIds || [],
        assignedLocations: extra.assignedLocations || [],
        ...extra.actor,
      },
      resource,
      action,
      extra.target || {},
    );

    if (!decision.allowed) {
      return sendError(res, "FORBIDDEN", decision.reason || "Permission denied.", {
        resource,
        action,
        role: req.auth.role,
      });
    }
    req.rbac = decision;
    next();
  };
}

/**
 * Checks role + individual location eligibility via `shared/rbac`.
 */
export function requireLocationAccess(getLocation, getAssignedLocations = () => []) {
  return (req, res, next) => {
    if (!req.auth || !req.auth.role) {
      return sendError(res, "UNAUTHORIZED", "Authentication required.");
    }
    const location = typeof getLocation === "function" ? getLocation(req) : String(getLocation);
    const assigned = getAssignedLocations(req) || [];
    const decision = evaluateLocationAccess(
      {
        userId: req.auth.userId || req.auth.email || "unknown",
        roles: [req.auth.role],
        assignedLocations: assigned,
      },
      location,
    );
    if (!decision.allowed) {
      return sendError(
        res,
        "FORBIDDEN",
        decision.reason || `Role "${req.auth.role}" is not authorized at "${location}".`,
      );
    }
    req.rbacLocation = decision;
    next();
  };
}
