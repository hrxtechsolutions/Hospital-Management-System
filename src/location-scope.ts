import type { Area, Entry } from "./hospital-demo";
import type { ApprovalItem } from "./approvals";
import type { StoredFile } from "./retention";
import type { Department } from "./departments";

const descriptions: Record<string, string> = {
  "OPD-1": "Outpatient clinic · Ground floor",
  "OPD-2": "Outpatient clinic · First floor",
  Emergency: "24/7 triage & urgent care",
  "General Ward": "Inpatient beds & general nursing",
  "Pediatric Ward": "Child care ward & observations",
  "Registration Desk": "New arrivals, check-ins & queues",
  "Central Laboratory": "Sample processing & verified reports",
  "Diagnostic Sample Desk": "Specimen collection & labeling",
  "OPD Pharmacy": "Outpatient prescription dispensing",
  "IPD Pharmacy": "Inpatient ward medication supply",
  "Emergency Pharmacy": "Urgent & critical medicine counter",
  "Billing Desk": "Invoices, payments & receipts",
  "Patient Portal": "Your visits, reports & bills",
};

export function locationDescription(location: string): string {
  return descriptions[location] ?? "Active care unit";
}

function stableBucket(id: string, total: number): number {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return sum % total;
}

export function scopeRowsByLocation(
  area: Area,
  rows: Entry[],
  location: string,
): Entry[] {
  if (!rows.length || location === "Patient Portal" || location === "Registration Desk") {
    return rows;
  }

  // Admissions: match ward name when viewing a ward/emergency unit
  if (area === "Admissions") {
    const wardMatch = rows.filter((row) => {
      const ward = (row.data.ward ?? "").toLowerCase();
      if (location === "General Ward") return ward.includes("general");
      if (location === "Pediatric Ward") return ward.includes("pediatric");
      if (location === "Emergency") return ward.includes("icu") || ward.includes("emergency");
      return true;
    });
    return wardMatch.length > 0 ? wardMatch : rows;
  }

  // Clinic & pharmacy divisions: deterministically scope records so each location shows its own set
  if (location === "OPD-1") {
    const scoped = rows.filter((r) => stableBucket(r.id, 2) === 0);
    return scoped.length > 0 ? scoped : rows;
  }
  if (location === "OPD-2") {
    const scoped = rows.filter((r) => stableBucket(r.id, 2) === 1);
    return scoped.length > 0 ? scoped : rows;
  }
  if (location === "Emergency") {
    const scoped = rows.filter((r) => stableBucket(r.id, 3) === 0);
    return scoped.length > 0 ? scoped : rows;
  }
  if (location === "General Ward") {
    const scoped = rows.filter((r) => stableBucket(r.id, 3) === 1);
    return scoped.length > 0 ? scoped : rows;
  }
  if (location === "Pediatric Ward") {
    const scoped = rows.filter((r) => stableBucket(r.id, 3) === 2);
    return scoped.length > 0 ? scoped : rows;
  }
  if (location === "OPD Pharmacy" || location === "IPD Pharmacy" || location === "Emergency Pharmacy") {
    const idx = location === "OPD Pharmacy" ? 0 : location === "IPD Pharmacy" ? 1 : 2;
    const scoped = rows.filter((r) => stableBucket(r.id, 3) === idx);
    return scoped.length > 0 ? scoped : rows;
  }
  if (location === "Central Laboratory" || location === "Diagnostic Sample Desk") {
    const idx = location === "Central Laboratory" ? 0 : 1;
    const scoped = rows.filter((r) => stableBucket(r.id, 2) === idx);
    return scoped.length > 0 ? scoped : rows;
  }

  return rows;
}

export function scopeApprovalsByLocation(items: ApprovalItem[], location: string): ApprovalItem[] {
  if (location === "Patient Portal" || location === "Registration Desk") return items;
  if (location === "Central Laboratory" || location === "Diagnostic Sample Desk") {
    const lab = items.filter(
      (i) => i.approver.includes("Lab") || i.requestedBy === "Lab",
    );
    return lab.length > 0 ? lab : items;
  }
  if (location.includes("Pharmacy")) {
    const rx = items.filter(
      (i) => i.approver.includes("Pharmacy") || i.requestedBy === "Pharmacy",
    );
    return rx.length > 0 ? rx : items;
  }
  if (location === "Billing Desk") {
    const bill = items.filter(
      (i) => i.approver.includes("Billing") || i.title.toLowerCase().includes("discharge"),
    );
    return bill.length > 0 ? bill : items;
  }
  if (location === "OPD-1" || location === "OPD-2") {
    const idx = location === "OPD-1" ? 0 : 1;
    const scoped = items.filter((_, i) => i % 2 === idx);
    return scoped.length > 0 ? scoped : items;
  }
  return items;
}

export function scopeFilesByLocation(files: StoredFile[], location: string): StoredFile[] {
  if (location === "Patient Portal" || location === "Registration Desk") return files;
  if (location === "Central Laboratory" || location === "Diagnostic Sample Desk") {
    const lab = files.filter((f) => f.category === "Lab report" || f.category === "Scan / Imaging");
    return lab.length > 0 ? lab : files;
  }
  if (location.includes("Pharmacy")) {
    const rx = files.filter((f) => f.category === "Prescription");
    return rx.length > 0 ? rx : files;
  }
  if (location === "Billing Desk") {
    const inv = files.filter((f) => f.category === "Invoice");
    return inv.length > 0 ? inv : files;
  }
  return files;
}

export function scopeDepartmentsByLocation(
  departments: Department[],
  location: string,
): Department[] {
  if (location === "Emergency") {
    return departments.filter(
      (d) =>
        /emergency|critical|ambulance|blood bank|anesthes|trauma|icu|radiology|x-ray|ct scan|surgical|surgery/i.test(
          d.name,
        ),
    );
  }
  if (location === "Pediatric Ward") {
    return departments.filter(
      (d) =>
        /pediatric|neonat|nicu|maternit|obstetric|gynecol|child|home healthcare|dietary|nutrition/i.test(
          d.name,
        ),
    );
  }
  if (location === "General Ward") {
    return departments.filter(
      (d) =>
        d.categoryId === 2 ||
        d.categoryId === 9 ||
        d.categoryId === 8 ||
        /general medicine|general surgery|physiotherapy|pharmacy|bed management|admission/i.test(
          d.name,
        ),
    );
  }
  if (location === "Registration Desk") {
    return departments.filter(
      (d) =>
        d.categoryId === 6 ||
        d.categoryId === 7 ||
        /feedback|international|visitor|help desk|telemedicine|counseling/i.test(d.name),
    );
  }
  if (location === "OPD-1") {
    return departments.filter(
      (d) =>
        (d.categoryId === 1 && d.id <= 15) ||
        /opd pharmacy|reception|patient registration|appointment|sample collection|central laboratory/i.test(
          d.name,
        ),
    );
  }
  if (location === "OPD-2") {
    return departments.filter(
      (d) =>
        (d.categoryId === 1 && d.id > 15) ||
        d.categoryId === 3 ||
        d.categoryId === 4,
    );
  }
  if (location === "Central Laboratory" || location === "Diagnostic Sample Desk") {
    return departments.filter((d) => d.categoryId === 3);
  }
  if (location.includes("Pharmacy")) {
    return departments.filter((d) => d.categoryId === 4);
  }
  if (location === "Billing Desk") {
    return departments.filter((d) => d.categoryId === 7);
  }
  return departments;
}
