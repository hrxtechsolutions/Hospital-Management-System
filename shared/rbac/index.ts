export { ROLES, type Role } from "./roles.ts";
export { RESOURCES, type Resource } from "./resources.ts";
export { ACTIONS, type AccessAction } from "./actions.ts";
export { ACCESS_SCOPES, type AccessScope, type Permission } from "./scopes.ts";
export type { AccessContext, ResourceContext, AccessDecision } from "./access-context.ts";
export { LOCATIONS_BY_ROLE, ROLE_DEPARTMENTS } from "./locations.ts";
export { PERMISSION_MATRIX } from "./permission-matrix.ts";
export {
  evaluateAccess,
  evaluateLocationAccess,
  canAccess,
  canAccessLocation,
  listResourcesForRole,
} from "./access-policy.ts";
