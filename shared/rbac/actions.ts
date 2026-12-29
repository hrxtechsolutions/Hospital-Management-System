/**
 * Expanded access actions covering general, workflow, clinical, financial,
 * and security operations. Not every action applies to every resource.
 */
export const ACTIONS = [
  // General
  "read",
  "create",
  "update",
  "delete",
  "export",
  "import",
  "print",
  "archive",
  "restore",

  // Workflow
  "assign",
  "reassign",
  "submit",
  "approve",
  "reject",
  "cancel",
  "verify",
  "complete",
  "reopen",

  // Clinical
  "order",
  "prescribe",
  "dispense",
  "administer",
  "collect",
  "validate",
  "sign",
  "release",
  "amend",
  "admit",
  "transfer",
  "discharge",

  // Financial
  "collect_payment",
  "refund",
  "apply_discount",
  "reconcile",
  "void",

  // Security
  "configure",
  "manage_permissions",
  "emergency_access",
] as const;

export type AccessAction = (typeof ACTIONS)[number];
