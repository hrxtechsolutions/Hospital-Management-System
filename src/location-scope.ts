import type { Area, Entry } from "./hospital-demo";
import type { ApprovalItem } from "./approvals";
import type { StoredFile } from "./retention";
import type { Department } from "./departments";

const descriptions: Record<string, string> = {
  "Administration Office": "Hospital-wide administration & oversight",
  "OPD-1": "Outpatient clinic · Ground floor",
  "OPD-2": "Outpatient clinic · First floor",
  Emergency: "24/7 triage & urgent care",
  "Emergency Registration Desk": "Urgent arrivals & fast-track intake",
  "General Ward": "Inpatient beds & general nursing",
  "Pediatric Ward": "Child care ward & observations",
  "Maternity Ward": "Maternal care & inpatient beds",
  "Private Ward": "Private inpatient rooms & care",
  ICU: "Intensive care unit · Critical monitoring",
  NICU: "Neonatal intensive care unit",
  PICU: "Pediatric intensive care unit",
  HDU: "High dependency unit",
  "Operation Theatre": "Surgical scheduling & OT workflows",
  "Recovery Room": "Post-procedure monitoring",
  "Labor Room": "Delivery & maternal care suite",
  "Dialysis Unit": "Renal dialysis sessions & care",
  "Consultation Room": "Specialist outpatient consultations",
  "Isolation Ward": "Infectious disease isolation beds",
  "Observation Room": "Short-stay monitoring & vitals",
  "Injection Room": "Injection & medication administration",
  "Dressing Room": "Wound care & dressing procedures",
  "Vaccination Room": "Immunization & vaccine records",
  "Nursing Station": "Shift handovers, tasks & bedside vitals",
  "Registration Desk": "New arrivals, check-ins & queues",
  "Appointment Desk": "Visit booking & schedule coordination",
  "Enquiry Desk": "Visitor info & patient support",
  "Admission Desk": "Inpatient bed allocation & intake",
  "Discharge Desk": "Discharge summaries & bed release",
  "Diagnostic Reception": "Scan & lab arrival check-in",
  "Diagnostic Center": "Imaging, scans & diagnostics",
  "Central Laboratory": "Sample processing & verified reports",
  "Diagnostic Sample Desk": "Specimen collection & labeling",
  "Sample Collection Center": "Walk-in sample collection",
  "Pathology Laboratory": "Pathology tests & reporting",
  "Biochemistry Laboratory": "Biochemistry assays & results",
  "Microbiology Laboratory": "Microbiology cultures & reports",
  "Hematology Laboratory": "Blood counts & hematology analysis",
  "Histopathology Laboratory": "Tissue pathology & reporting",
  "Emergency Laboratory": "STAT urgent lab testing",
  "Molecular Diagnostics Laboratory": "PCR & molecular diagnostics",
  "OPD Pharmacy": "Outpatient prescription dispensing",
  "IPD Pharmacy": "Inpatient ward medication supply",
  "Emergency Pharmacy": "Urgent & critical medicine counter",
  "Central Medicine Store": "Bulk medicine stock & batches",
  "Pharmacy Dispensing Counter": "Direct prescription dispensing",
  "Medicine Return Counter": "Returned medicine verification",
  "Billing Desk": "Invoices, payments & receipts",
  "OPD Billing Counter": "Outpatient fee collection",
  "IPD Billing Counter": "Inpatient billing & deposits",
  "Emergency Billing Counter": "Emergency fee & billing desk",
  "Pharmacy Billing Counter": "Medicine invoice & receipt counter",
  "Diagnostic Billing Counter": "Lab & imaging billing counter",
  "Discharge Billing Counter": "Final settlement & clearance",
  "Insurance Desk": "Insurance pre-auth & TPA claims",
  "Central Store": "Supplies, procurement & inventory",
  "Blood Bank": "Blood inventory, crossmatch & issue",
  "Medical Records Room": "Archived files & 6-month retention",
  "Hospital Canteen": "Patient diets & food services",
  "Patient Portal": "Your visits, reports & bills",
  "Finance Office": "Revenue, expenses, P&L & cash flow",
  "Accounts & Audit Desk": "Vendor payments, salaries & ledger",
  "TPA & Claims Counter": "Pre-authorisation & claim settlements",
  "Clinical Nutrition Office": "Therapeutic diet plans & allergies",
  "Inpatient Dietetics Desk": "Ward meal plans & kitchen coordination",
  "Central Kitchen": "Meal preparation, stock & distribution",
  "Housekeeping Control Room": "Room, ward & OT cleaning schedules",
  "Ward Sanitation Desk": "Discharge cleaning & sanitation stock",
  "Central Laundry Unit": "Linen washing, disinfection & stock",
  "Linen Distribution Desk": "Ward bedsheet, blanket & uniform issue",
  "Engineering & Maintenance": "Facility repairs, HVAC, electrical & plumbing",
  "Biomedical Workshop": "Medical equipment & preventive maintenance",
  "Main Security Gate": "Visitor passes, entry/exit & gate logs",
  "Security Control Room": "Incidents, restricted access & alerts",
  "Transport & Ambulance Desk": "Ambulances, drivers & vehicle dispatch",
  "HR Office": "Recruitment, employee master & onboarding",
};

export function allowedTileSetForLocation(location: string): Set<string> | null {
  if (location === "Administration Office" || location === "Patient Portal") {
    return null; // null = show all role-permitted tiles
  }
  const l = location.toLowerCase();
  if (l.includes("hr office")) {
    return new Set(["Users", "Departments", "Approvals", "Files"]);
  }
  if (l.includes("pharmacy") || l.includes("medicine")) {
    return new Set(["Approvals", "Departments", "Pharmacy", "Patients", "Billing", "Files"]);
  }
  if (l.includes("laboratory") || l.includes("sample") || l.includes("diagnostic center")) {
    return new Set(["Approvals", "Departments", "Operations", "Lab", "Patients", "Files"]);
  }
  if (l.includes("billing") || l.includes("insurance")) {
    return new Set(["Approvals", "Departments", "Operations", "Billing", "Patients", "Reports", "Files"]);
  }
  if (l.includes("blood bank")) {
    return new Set(["Approvals", "Departments", "Operations", "Lab", "Patients", "Files"]);
  }
  if (l.includes("canteen")) {
    return new Set(["Approvals", "Departments", "Operations", "Files"]);
  }
  if (l.includes("central store")) {
    return new Set(["Approvals", "Departments", "Operations", "Pharmacy", "Files"]);
  }
  if (l.includes("medical records")) {
    return new Set(["Approvals", "Departments", "Operations", "Patients", "Files", "Reports", "Activity"]);
  }
  if (l.includes("registration") || l.includes("appointment") || l.includes("enquiry") || l.includes("diagnostic reception")) {
    return new Set(["QR Booking", "Approvals", "Departments", "Operations", "Appointments", "Patients", "Doctors", "Billing", "Files"]);
  }
  if (l.includes("admission") || l.includes("discharge")) {
    return new Set(["Approvals", "Departments", "Operations", "Admissions", "Patients", "Doctors", "Billing", "Files"]);
  }
  if (l.includes("operation theatre") || l.includes("recovery") || l.includes("labor") || l.includes("dialysis")) {
    return new Set(["Approvals", "Departments", "Operations", "Patients", "Doctors", "Consultations", "Nursing", "Admissions", "Files"]);
  }
  if (l.includes("emergency") || l.includes("icu") || l.includes("nicu") || l.includes("picu") || l.includes("hdu") || l.includes("isolation") || l.includes("observation")) {
    return new Set(["Approvals", "Departments", "Operations", "Patients", "Doctors", "Consultations", "Nursing", "Admissions", "Lab", "Pharmacy", "Files"]);
  }
  if (l.includes("ward") || l.includes("nursing") || l.includes("injection") || l.includes("dressing") || l.includes("vaccination")) {
    return new Set(["Approvals", "Departments", "Operations", "Patients", "Doctors", "Nursing", "Admissions", "Pharmacy", "Files"]);
  }
  if (l.includes("opd") || l.includes("consultation")) {
    return new Set(["QR Booking", "Approvals", "Departments", "Operations", "Appointments", "Patients", "Doctors", "Consultations", "Lab", "Pharmacy", "Files"]);
  }
  return null;
}

export function scopeDesksByLocation(desks: string[], location: string): string[] {
  if (location === "Administration Office") return desks;
  const l = location.toLowerCase();
  if (l.includes("operation theatre") || l.includes("recovery")) {
    return desks.filter((d) => ["Operating rooms", "Blood bank", "Care plans", "Handover", "Nursing tasks", "Documents"].includes(d));
  }
  if (l.includes("emergency") || l.includes("icu") || l.includes("nicu") || l.includes("picu") || l.includes("hdu")) {
    return desks.filter((d) => ["Emergency", "Operating rooms", "Radiology", "Blood bank", "Ambulance", "Handover", "Nursing tasks", "Care plans", "Documents"].includes(d));
  }
  if (l.includes("laboratory") || l.includes("sample") || l.includes("diagnostic")) {
    return desks.filter((d) => ["Lab samples", "Radiology", "Referrals", "Documents"].includes(d));
  }
  if (l.includes("billing") || l.includes("insurance")) {
    return desks.filter((d) => ["Insurance", "Documents"].includes(d));
  }
  if (l.includes("central store")) {
    return desks.filter((d) => ["Procurement", "Suppliers", "Documents"].includes(d));
  }
  if (l.includes("blood bank")) {
    return desks.filter((d) => ["Blood bank", "Lab samples", "Documents"].includes(d));
  }
  if (l.includes("canteen")) {
    return desks.filter((d) => ["Housekeeping", "Suppliers", "Procurement", "Documents"].includes(d));
  }
  if (l.includes("registration") || l.includes("appointment") || l.includes("enquiry") || l.includes("opd")) {
    return desks.filter((d) => ["Visit queue", "Waitlist", "Referrals", "Insurance", "Documents"].includes(d));
  }
  return desks;
}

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
