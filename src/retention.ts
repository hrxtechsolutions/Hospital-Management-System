export const RETENTION_MONTHS = 6;
export const RETENTION_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;

export type StoredFile = {
  id: string;
  name: string;
  category: "Lab report" | "Scan / Imaging" | "Prescription" | "Consent form" | "Invoice" | "Other";
  sizeLabel: string;
  uploadedAt: string; // ISO date string YYYY-MM-DD
  expiresAt: string; // ISO date string YYYY-MM-DD
  uploadedBy: string;
};

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

export function daysAgo(days: number, now: Date = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  return isoDate(d);
}

export function daysUntilExpiry(file: StoredFile, now: Date = new Date()): number {
  const today = new Date(`${isoDate(now)}T12:00:00Z`).getTime();
  const expiry = new Date(`${file.expiresAt}T12:00:00Z`).getTime();
  return Math.ceil((expiry - today) / DAY_MS);
}

export function isExpired(file: StoredFile, now: Date = new Date()): boolean {
  return daysUntilExpiry(file, now) <= 0;
}

export function pruneExpiredFiles(
  files: StoredFile[],
  now: Date = new Date(),
): { active: StoredFile[]; deleted: StoredFile[] } {
  const active: StoredFile[] = [];
  const deleted: StoredFile[] = [];
  for (const file of files) {
    if (isExpired(file, now)) deleted.push(file);
    else active.push(file);
  }
  return { active, deleted };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function fileStatusLabel(file: StoredFile, now: Date = new Date()): "Expiring soon" | "Active" {
  return daysUntilExpiry(file, now) <= 14 ? "Expiring soon" : "Active";
}

export function seedFiles(now: Date = new Date()): StoredFile[] {
  const make = (
    id: string,
    name: string,
    category: StoredFile["category"],
    sizeLabel: string,
    ageDays: number,
    uploadedBy: string,
  ): StoredFile => {
    const uploadedAt = daysAgo(ageDays, now);
    return {
      id,
      name,
      category,
      sizeLabel,
      uploadedAt,
      expiresAt: addDays(uploadedAt, RETENTION_DAYS),
      uploadedBy,
    };
  };

  return [
    make("DOC-1001", "cbc-panel-report.pdf", "Lab report", "248 KB", 8, "Lab"),
    make("DOC-1002", "chest-xray-ward-a.pdf", "Scan / Imaging", "1.4 MB", 42, "Doctor"),
    make("DOC-1003", "admission-consent-signed.pdf", "Consent form", "312 KB", 95, "Reception"),
    make("DOC-1004", "prescription-batch-09.pdf", "Prescription", "124 KB", 169, "Pharmacy"),
    make("DOC-1005", "legacy-invoice-archive.pdf", "Invoice", "190 KB", 192, "Cashier"),
  ];
}
