import {
  dateAt,
  entry,
  seedDemo,
  type Store,
  type RecordData,
  type Entry,
  patientId,
} from "./hospital-demo.ts";
import type { Role } from "./demo-auth.ts";

// Field definitions bind operational forms to the same in-memory directories as the clinical pages.
type Desk = { roles: Role[]; create: string; fields: string[]; states: string[]; sample: string[] };
function desk(
  roles: Role[],
  create: string,
  fields: string[],
  states: string[],
  sample: string[],
): Desk {
  return { roles, create, fields, states, sample };
}
export const desks = {
  "Visit queue": desk(
    ["Reception", "Nurse", "Doctor"],
    "Check in",
    ["Patient", "Doctor", "Visit reason"],
    ["Waiting", "In consultation", "Checked out"],
    ["PT-1043", "DR-002", "Follow-up"],
  ),
  Waitlist: desk(
    ["Reception"],
    "Add to waitlist",
    ["Patient", "Doctor", "Preferred date", "Notes"],
    ["Waiting", "Contacted", "Closed"],
    ["PT-1044", "DR-001", dateAt(2), "Morning preferred"],
  ),
  Emergency: desk(
    ["Reception", "Doctor", "Nurse"],
    "Register arrival",
    ["Patient", "Priority", "Location", "Presenting concern"],
    ["Arrived", "In review", "Transferred"],
    ["PT-1045", "Urgent", "Bay 2", "Transferred from clinic"],
  ),
  "Operating rooms": desk(
    ["Doctor", "Nurse"],
    "Schedule procedure",
    ["Patient", "Theatre", "Doctor", "Date", "Time", "Procedure"],
    ["Scheduled", "In progress", "Recovery", "Completed"],
    ["PT-1046", "OT 1", "DR-001", dateAt(1), "11:00", "Scheduled procedure"],
  ),
  Radiology: desk(
    ["Doctor", "Lab"],
    "Request scan",
    ["Patient", "Modality", "Region", "Doctor"],
    ["Requested", "Acquired", "Reported"],
    ["PT-1047", "X-ray", "Wrist", "DR-002"],
  ),
  "Blood bank": desk(
    ["Lab"],
    "Register unit",
    ["Unit code", "Blood group", "Component", "Expiry date"],
    ["Available", "Reserved", "Issued"],
    ["BG-104", "O+", "Red cells", dateAt(15)],
  ),
  "Care plans": desk(
    ["Doctor", "Nurse"],
    "Create care plan",
    ["Patient", "Goal", "Assigned nurse", "Review date"],
    ["Planned", "Active", "Reviewed"],
    ["PT-1044", "Daily observation", "Rina Lee", dateAt(1)],
  ),
  Handover: desk(
    ["Nurse", "Doctor"],
    "Add handover",
    ["Patient", "Shift", "Receiving staff", "Notes"],
    ["Awaiting review", "Acknowledged"],
    ["PT-1044", "Evening", "Rina Lee", "Review observation chart"],
  ),
  "Nursing tasks": desk(
    ["Nurse"],
    "Assign task",
    ["Patient", "Task type", "Time", "Instructions"],
    ["Assigned", "In progress", "Completed"],
    ["PT-1044", "Fluid chart", "14:00", "Update intake and output"],
  ),
  Referrals: desk(
    ["Doctor"],
    "Create referral",
    ["Patient", "Department", "Doctor", "Reason"],
    ["Requested", "Accepted", "Closed"],
    ["PT-1042", "Cardiology", "DR-002", "Routine specialist review"],
  ),
  "Lab samples": desk(
    ["Lab"],
    "Collect sample",
    ["Lab order", "Specimen", "Collected by"],
    ["Collected", "Processing", "Verified"],
    ["LAB-302", "Blood", "Jules Martin"],
  ),
  Insurance: desk(
    ["Cashier", "Reception"],
    "Submit claim",
    ["Invoice", "Provider", "Policy number", "Claim amount"],
    ["Submitted", "In review", "Approved", "Settled"],
    ["INV-109", "Harbor Health", "H-324", "900"],
  ),
  Suppliers: desk(
    ["Pharmacy"],
    "Add supplier",
    ["Supplier name", "Category", "Contact", "Email"],
    ["Active", "Inactive"],
    ["Meridian Medical", "Medicines", "Taylor Roy", "taylor@example.test"],
  ),
  Procurement: desk(
    ["Pharmacy"],
    "Purchase order",
    ["Supplier", "Stock batch", "Units", "Unit price", "Expected date"],
    ["Requested", "Approved", "Received"],
    ["Suppliers-1", "MED-102", "40", "150", dateAt(3)],
  ),
  "Staff shifts": desk(
    [],
    "Schedule shift",
    ["Staff", "Department", "Shift", "Date"],
    ["Scheduled", "On duty", "Checked out"],
    ["ST-004", "Nursing", "Morning", dateAt()],
  ),
  "Leave requests": desk(
    [],
    "Request leave",
    ["Staff", "Start date", "End date", "Reason"],
    ["Requested", "Approved", "Closed"],
    ["ST-102", dateAt(3), dateAt(5), "Personal leave"],
  ),
  Ambulance: desk(
    ["Reception", "Nurse"],
    "Dispatch vehicle",
    ["Vehicle", "Destination", "Driver", "Time"],
    ["Dispatched", "At destination", "Returned"],
    ["AMB-02", "North clinic", "Casey Ray", "10:30"],
  ),
  Housekeeping: desk(
    ["Nurse", "Reception"],
    "Assign cleaning",
    ["Location", "Assigned to", "Task type", "Priority"],
    ["Assigned", "Cleaning", "Inspected"],
    ["Observation ward", "Sam Gray", "Room cleaning", "Routine"],
  ),
  Documents: desk(
    ["Reception", "Doctor"],
    "Register document",
    ["Patient", "Document type", "Reference", "Notes"],
    ["Filed", "Reviewed", "Archived"],
    ["PT-1042", "Consent", "DOC-172", "Outpatient consent form"],
  ),
} satisfies Record<string, Desk>;
export type DeskName = keyof typeof desks;
export const deskNames = Object.keys(desks) as DeskName[];
export const isDesk = (name: string): name is DeskName => Object.hasOwn(desks, name);
export const canOpen = (role: Role, name: DeskName) =>
  role === "Admin" || (desks[name] as Desk).roles.includes(role);
export type Operations = Record<DeskName, Entry[]>;
export function seedOperations() {
  return Object.fromEntries(
    deskNames.map((name) => {
      const d = desks[name];
      return [
        name,
        [
          entry(`${name}-1`, name, {
            ...Object.fromEntries(d.fields.map((f, i) => [f, d.sample[i]])),
            status: d.states[0],
            created: dateAt(),
          }),
        ],
      ];
    }),
  ) as Operations;
}
const directory = {
  Patient: "Patients",
  Doctor: "Doctors",
  Staff: "Users",
  Invoice: "Billing",
  "Lab order": "Lab",
  "Stock batch": "Pharmacy",
} as const;
export function directoryOptions(field: string, db: Store, ops: Operations) {
  if (field === "Supplier") return ops.Suppliers.map((r) => [r.id, r.data["Supplier name"]]);
  if (!Object.hasOwn(directory, field)) return null;
  const area = directory[field as keyof typeof directory];
  return db[area]
    .filter((r) =>
      area === "Pharmacy"
        ? r.data.kind === "Stock"
        : area === "Billing"
          ? r.data.kind === "Bill"
          : true,
    )
    .map((r) => [r.id, `${r.name} · ${r.id}`]);
}
export const choices: Record<string, string[]> = {
  Priority: ["Routine", "Urgent", "Immediate"],
  Shift: ["Morning", "Evening", "Night"],
  Theatre: ["OT 1", "OT 2", "OT 3"],
  Modality: ["X-ray", "MRI", "CT", "Ultrasound"],
  "Blood group": ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"],
  Component: ["Red cells", "Plasma", "Platelets"],
  Specimen: ["Blood", "Urine", "Swab"],
  "Document type": ["Consent", "Referral", "Insurance", "Certificate", "Discharge summary"],
};
export function updateDesk(
  name: DeskName,
  role: Role,
  db: Store,
  ops: Operations,
  input: RecordData,
  id?: string,
) {
  const fail = (error: string) => ({ ok: false, error }) as const;
  if (!canOpen(role, name)) return fail("Not available for this role.");
  const { fields, states } = desks[name],
    list = ops[name];
  const current = list.find((r) => r.id === id);
  const value = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, v.trim()]));
  let rows: Entry[];
  let nextDb = db;
  if (!id) {
    for (const f of fields) {
      if (!value[f]) return fail(`Enter ${f.toLowerCase()}.`);
      const options = directoryOptions(f, db, ops);
      if (options && !options.some(([key]) => key === value[f]))
        return fail(`Choose a valid ${f.toLowerCase()}.`);
    }
    const active = list.filter((r) => r.data.status !== states.at(-1));
    if (name === "Visit queue" && active.some((r) => r.data.Patient === value.Patient))
      return fail("Already checked in.");
    if (
      name === "Operating rooms" &&
      active.some(
        (r) =>
          r.data.Date === value.Date &&
          r.data.Time === value.Time &&
          ["Theatre", "Doctor", "Patient"].some((f) => r.data[f] === value[f]),
      )
    )
      return fail("This time is already reserved.");
    if (name === "Leave requests" && value["End date"] < value["Start date"])
      return fail("End date must follow the start date.");
    if (
      name === "Procurement" &&
      (!Number.isSafeInteger(+value.Units) ||
        +value.Units < 1 ||
        +value["Unit price"] <= 0 ||
        ops.Suppliers.find((s) => s.id === value.Supplier)?.data.status !== "Active")
    )
      return fail("Choose an active supplier and positive units and price.");
    if (
      name === "Insurance" &&
      +value["Claim amount"] >
        Number(db.Billing.find((b) => b.id === value.Invoice)?.data.total) / 100
    )
      return fail("Claim exceeds the invoice total.");
    if (name === "Blood bank" && list.some((r) => r.data["Unit code"] === value["Unit code"]))
      return fail("This unit is already registered.");
    if (name === "Lab samples" && list.some((r) => r.data["Lab order"] === value["Lab order"]))
      return fail("A sample is already linked to this order.");
    rows = [
      entry(`${name}-${list.length + 1}`, name, { ...value, status: states[0], created: dateAt() }),
      ...list,
    ];
  } else {
    if (!current) return fail("Record not found.");
    const next = states[states.indexOf(current.data.status) + 1];
    if (!next) return fail("This workflow is complete.");
    if (name === "Blood bank" && current.data["Expiry date"] < dateAt())
      return fail("This unit has expired.");
    if (name === "Visit queue" && current.data.visit && next === "Checked out")
      nextDb = {
        ...db,
        Appointments: db.Appointments.map((r) =>
          r.id === current.data.visit && r.data.status === "Confirmed"
            ? { ...r, data: { ...r.data, status: "Completed" } }
            : r,
        ),
      };
    if (name === "Procurement" && next === "Received") {
      const batch = db.Pharmacy.find((r) => r.id === current.data["Stock batch"]);
      if (!batch || batch.data.expiry < dateAt())
        return fail("Select an unexpired batch on a new order.");
      nextDb = {
        ...db,
        Pharmacy: db.Pharmacy.map((r) =>
          r === batch
            ? {
                ...r,
                data: { ...r.data, quantity: String(+r.data.quantity + +current.data.Units) },
              }
            : r,
        ),
      };
    }
    if (name === "Radiology" && next === "Reported" && !value.Report)
      return fail("Enter your report before completing the request.");
    rows = list.map((r) =>
      r === current
        ? {
            ...r,
            data: { ...r.data, ...(value.Report ? { Report: value.Report } : {}), status: next },
          }
        : r,
    );
  }
  return { ok: true, ops: { ...ops, [name]: rows }, db: nextDb } as const;
}

// Larger fictional census for the workspace. Keep the small fixture for isolated workflow tests.
export function seedWorkspace() {
  const db = seedDemo();
  Object.assign(db.Patients[0].data, {
    blood: "A+",
    allergies: "None reported",
    emergency: "Sam Chen · 555-0123",
    insurance: "Harbor Health",
  });
  const first = [
    "Amara",
    "Evan",
    "Liam",
    "Sofia",
    "Olivia",
    "James",
    "Arjun",
    "Isla",
    "Ravi",
    "Priya",
    "Aisha",
    "Mia",
    "Ava",
    "Noah",
    "Luis",
    "Mei",
    "Aditi",
    "Theo",
    "Lily",
    "Ana",
  ];
  const last = [
    "Wilson",
    "Patel",
    "Davis",
    "Flores",
    "Murphy",
    "Sharma",
    "Carter",
    "Reed",
    "Hill",
    "Park",
    "Anderson",
    "Roy",
  ];
  for (let i = 0; i < 197; i++)
    db.Patients.push(
      entry(`PT-${1045 + i}`, `${first[i % 20]} ${last[Math.floor(i / 20)]}`, {
        email: `demo${i}@example.test`,
        dob: `${1960 + (i % 48)}-05-11`,
        phone: `555-${1200 + i}`,
        status: "Registered",
      }),
    );
  for (const [i, [name, specialty]] of [
    ["Elena Morris", "Pediatrics"],
    ["Rohan Das", "Neurology"],
    ["Sarah Lin", "Orthopedics"],
    ["Mira Rao", "Dermatology"],
  ].entries())
    db.Doctors.push(
      entry(`DR-00${i + 3}`, `Dr. ${name}`, {
        specialty,
        days: "Monday–Sunday",
        start: "08:00",
        end: "18:00",
        status: "On roster",
      }),
    );
  const counts = [
    36, 52, 41, 65, 48, 53, 62, 40, 56, 38, 63, 58, 46, 51, 37, 59, 42, 55, 62, 47, 56, 46, 42, 32,
    55, 44, 64, 49, 58, 72,
  ];
  counts.forEach((n, i) => {
    const day = dateAt(i - 29);
    for (let j = 0; j < n; j++) {
      const pid = db.Patients[3 + ((i * 17 + j) % 197)].id;
      const hr = 8 + Math.floor(j / 8);
      db.Appointments.push(
        entry(`VIS-${i}-${j}`, ["Review", "Follow-up", "Consultation", "New visit"][j % 4], {
          date: day,
          patient: pid,
          doctor: db.Doctors[2 + (j % 4)].id,
          time: `${String(hr).padStart(2, "0")}:${j % 8 < 4 ? "00" : "30"}`,
          status: i === 29 && j >= 8 ? "Confirmed" : "Completed",
        }),
      );
    }
    const amount = String(n * (51000 + (i % 5) * 8000));
    db.Billing.push(
      entry(`SET-${i}`, "Clinic settlement", {
        kind: "Receipt",
        patient: db.Patients[i + 4].id,
        date: day,
        method: ["Card", "Cash", "UPI"][i % 3],
        amount,
        bill: `BIL-${i}`,
        status: "Received",
      }),
      entry(`BIL-${i}`, "Clinical services", {
        kind: "Bill",
        patient: db.Patients[i + 4].id,
        date: day,
        total: amount,
        paid: amount,
        status: "Paid",
      }),
    );
    for (let k = 0; k < [8, 17, 11, 22, 15, 20, 26][i % 7]; k++)
      db.Admissions.push(
        entry(`H-${i}-${k}`, "Admission", {
          kind: "History",
          date: day,
          patient: db.Patients[3 + ((i * 7 + k) % 197)].id,
          status: "Complete",
          to: `Ward ${1 + (k % 4)}`,
        }),
      );
  });
  for (let i = 0; i < 37; i++) {
    const ward = ["General Ward", "ICU", "Private", "Observation"][i % 4],
      number = String(i + 1).padStart(2, "0");
    db.Admissions.push(
      entry(`WD-${number}`, `${ward} ${number}`, {
        kind: "Bed",
        ward,
        ...(i < 28
          ? { patient: db.Patients[i + 4].id, date: dateAt(-i % 6), status: "Occupied" }
          : { status: "Available" }),
      }),
    );
  }
  for (let i = 0; i < 6; i++)
    db.Nursing.push(
      entry(`OBS-${i}`, "Vitals assessment", {
        date: dateAt(i - 5),
        patient: patientId,
        pressure: "120/80",
        pulse: String([78, 75, 79, 71, 74, 72][i]),
        oxygen: "98",
        temperature: "36.7",
        status: "Recorded",
      }),
    );
  return db;
}
