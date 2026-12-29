/**
 * Shared Entity ID Contracts — single source of truth across UI, API, and Postgres.
 * Format: <PREFIX>-<IDENTIFIER> (e.g. PAT-101, PAT-QR-4821, DEPT-086, DOC-1001)
 */

export const ID_PREFIXES = {
  user: "USR",
  patient: "PAT",
  doctor: "DOC",
  appointment: "APT",
  consultation: "CON",
  vitals: "VIT",
  lab: "LAB",
  pharmacy: "RX",
  admission: "ADM",
  billing: "BIL",
  approval: "APR",
  file: "FILE",
  department: "DEPT",
  location: "LOC",
} as const;

export type EntityKey = keyof typeof ID_PREFIXES;
export type EntityPrefix = (typeof ID_PREFIXES)[EntityKey];

/**
 * Matches standard IDs such as:
 * - PAT-101
 * - DEPT-001
 * - PAT-QR-4821
 * - APR-QR-1024
 */
export function idPattern(entity: EntityKey): RegExp {
  const prefix = ID_PREFIXES[entity];
  return new RegExp(`^${prefix}-(?:[A-Z]+-)?\\d{3,}$`);
}

export function isValidEntityId(value: string, entity: EntityKey): boolean {
  if (typeof value !== "string") return false;
  return idPattern(entity).test(value.trim());
}

export function formatEntityId(
  entity: EntityKey,
  numericPart: number,
  options?: { tag?: string; pad?: number },
): string {
  const prefix = ID_PREFIXES[entity];
  const pad = options?.pad ?? 3;
  const num = String(Math.max(1, Math.floor(numericPart))).padStart(pad, "0");
  return options?.tag ? `${prefix}-${options.tag.toUpperCase()}-${num}` : `${prefix}-${num}`;
}

export function parseEntityPrefix(id: string): EntityKey | null {
  if (typeof id !== "string") return null;
  const trimmed = id.trim();
  for (const [key, prefix] of Object.entries(ID_PREFIXES) as [EntityKey, string][]) {
    if (trimmed.startsWith(`${prefix}-`) && idPattern(key).test(trimmed)) {
      return key;
    }
  }
  return null;
}
