import type { Resource } from "./resources.ts";
import type { AccessAction } from "./actions.ts";

/**
 * Authorization scopes evaluated strictly against trusted backend context,
 * never raw values submitted by the frontend.
 */
export const ACCESS_SCOPES = [
  "platform",
  "hospital",
  "branch",
  "department",
  "location",
  "assigned",
  "own",
] as const;

export type AccessScope = (typeof ACCESS_SCOPES)[number];

export interface Permission {
  resource: Resource;
  action: AccessAction;
  scope: AccessScope;
}
