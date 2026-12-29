import type { Role } from "./roles.ts";
import type { AccessScope } from "./scopes.ts";

/** Trusted authenticated subject context loaded from backend session / DB. */
export interface AccessContext {
  userId: string;
  roles: readonly Role[];
  hospitalId: string;
  branchId?: string;
  departmentIds?: readonly string[];
  assignedLocations?: readonly string[];
  assignedPatientIds?: readonly string[];
  patientId?: string;
  onActiveShift?: boolean;
}

/** Target record metadata resolved by the backend before authorization. */
export interface ResourceContext {
  hospitalId?: string;
  branchId?: string;
  departmentId?: string;
  location?: string;
  patientId?: string;
  requestedByUserId?: string;
  isSignedClinicalRecord?: boolean;
}

export interface AccessDecision {
  allowed: boolean;
  reason: string;
  matchedRole?: Role;
  matchedScope?: AccessScope;
}
