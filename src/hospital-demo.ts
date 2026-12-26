import { dateAt, nextDay, slotIssue, workPatterns, worksOn } from "./schedule.ts";
import { demoEmail, demoRoles } from "./demo-auth.ts";
import type { Role } from "./demo-auth";

export type RecordData = Record<string, string>;
export type Entry = { id: string; name: string; data: RecordData };
export type Area =
  | "Users"
  | "Patients"
  | "Doctors"
  | "Appointments"
  | "Consultations"
  | "Nursing"
  | "Lab"
  | "Pharmacy"
  | "Admissions"
  | "Billing";
export type Store = Record<Area, Entry[]>;
export type Action =
  | "refund"
  | "noShow"
  | "reviewLab"
  | "editPatient"
  | "editUser"
  | "editDoctor"
  | "reschedule"
  | "complete"
  | "user"
  | "userStatus"
  | "patient"
  | "doctor"
  | "schedule"
  | "appointment"
  | "cancel"
  | "consultation"
  | "vitals"
  | "labOrder"
  | "result"
  | "stock"
  | "restock"
  | "dispense"
  | "admit"
  | "transfer"
  | "discharge"
  | "bill"
  | "payment";
export const patientId = "PT-1042";
export const roles: Record<Area | "Reports", Role[]> = {
  Users: [],
  Patients: ["Reception", "Doctor", "Nurse"],
  Doctors: ["Reception", "Doctor", "Nurse"],
  Appointments: ["Reception", "Doctor", "Nurse", "Patient"],
  Consultations: ["Doctor"],
  Nursing: ["Nurse", "Doctor"],
  Lab: ["Lab", "Doctor", "Patient"],
  Pharmacy: ["Pharmacy"],
  Admissions: ["Nurse", "Reception", "Doctor"],
  Billing: ["Cashier", "Patient"],
  Reports: ["Cashier"],
};
export const actionRoles: Record<Action, Role[]> = {
  refund: ["Cashier"],
  noShow: ["Reception"],
  reviewLab: ["Lab"],
  editPatient: ["Reception"],
  editUser: [],
  editDoctor: [],
  reschedule: ["Reception", "Patient"],
  complete: ["Reception", "Doctor"],
  user: [],
  userStatus: [],
  patient: ["Reception"],
  doctor: [],
  schedule: ["Doctor"],
  appointment: ["Reception", "Patient"],
  cancel: ["Reception", "Patient"],
  consultation: ["Doctor"],
  vitals: ["Nurse"],
  labOrder: ["Doctor", "Lab"],
  result: ["Lab"],
  stock: ["Pharmacy"],
  restock: ["Pharmacy"],
  dispense: ["Pharmacy"],
  admit: ["Reception", "Nurse"],
  transfer: ["Nurse"],
  discharge: ["Doctor", "Nurse"],
  bill: ["Cashier"],
  payment: ["Cashier"],
};
export const canAct = (role: Role, action: Action) =>
  role === "Admin" || actionRoles[action].includes(role);

export { dateAt };
const dates = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" });
export const dateLabel = (value: string) => dates.format(new Date(`${value}T12:00:00`));
export const money = (cents: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
export const entry = (id: string, name: string, data: RecordData): Entry => ({ id, name, data });
export const nameOf = (db: Store, area: Area, id: string) =>
  db[area].find((item) => item.id === id)?.name ?? "—";
export const due = (row: Entry) => Number(row.data.total) - Number(row.data.paid);
export const pharmacyStatus = (item: Entry) =>
  item.data.kind !== "Stock"
    ? item.data.status
    : item.data.expiry < dateAt()
      ? "Expired"
      : Number(item.data.quantity) === 0
        ? "Out of stock"
        : item.data.expiry <= dateAt(30)
          ? "Expiring"
          : Number(item.data.quantity) < 15
            ? "Low stock"
            : "In stock";

export function seedDemo(): Store {
  return {
    Users: [
      ...demoRoles
        .filter((role) => role !== "Patient")
        .map((role, i) =>
          entry(
            `ST-00${i + 1}`,
            [
              "Alex Morgan",
              "Sam Roy",
              "Jordan Patel",
              "Rina Lee",
              "Jules Martin",
              "Leah Chen",
              "Evan Smith",
            ][i],
            { role, email: demoEmail(role), status: "Active" },
          ),
        ),
      entry("ST-101", "Avery Morgan", {
        role: "Reception",
        email: "avery@example.test",
        status: "Active",
      }),
      entry("ST-102", "Ellis Brown", {
        role: "Doctor",
        email: "ellis@example.test",
        status: "Active",
      }),
      entry("ST-103", "Lena Ortiz", {
        role: "Nurse",
        email: "lena@example.test",
        status: "Locked",
      }),
    ],
    Patients: [
      entry(patientId, "Maya Chen", {
        email: "maya@example.test",
        phone: "555-0101",
        dob: "1991-04-21",
        status: "Registered",
      }),
      entry("PT-1043", "Daniel Brooks", {
        email: "daniel@example.test",
        phone: "555-0102",
        dob: "1984-07-14",
        status: "Registered",
      }),
      entry("PT-1044", "Nina Shah", {
        email: "nina@example.test",
        phone: "555-0103",
        dob: "1978-02-09",
        status: "Registered",
      }),
    ],
    Doctors: [
      entry("DR-001", "Dr. Jordan Patel", {
        specialty: "General medicine",
        days: "Monday–Friday",
        start: "08:00",
        end: "16:00",
        status: "On roster",
      }),
      entry("DR-002", "Dr. Ellis Brown", {
        specialty: "Cardiology",
        days: "Tuesday–Saturday",
        start: "09:00",
        end: "17:00",
        status: "On roster",
      }),
    ],
    Appointments: [
      entry("AP-201", "Routine visit", {
        patient: patientId,
        doctor: "DR-001",
        date: nextDay("Monday–Friday"),
        time: "09:00",
        status: "Confirmed",
      }),
      entry("AP-202", "Follow-up", {
        patient: "PT-1043",
        doctor: "DR-002",
        date: nextDay("Tuesday–Saturday"),
        time: "10:30",
        status: "Confirmed",
      }),
      entry("AP-203", "Initial visit", {
        patient: "PT-1044",
        doctor: "DR-001",
        date: dateAt(),
        time: "13:15",
        status: "Cancelled",
      }),
    ],
    Consultations: [
      entry("CS-202", "Routine follow-up", {
        patient: patientId,
        diagnosis: "Fictional routine follow-up",
        notes: "Sample visit notes only.",
        date: dateAt(-1),
        status: "Complete",
      }),
    ],
    Nursing: [
      entry("VT-031", "Vitals assessment", {
        patient: "PT-1044",
        date: dateAt(),
        pressure: "118/76",
        pulse: "74",
        temperature: "36.8",
        oxygen: "98",
        status: "Recorded",
      }),
    ],
    Lab: [
      entry("LAB-301", "Complete blood count", {
        patient: patientId,
        date: dateAt(-1),
        result: "Fictional report — sample findings only.",
        status: "Published",
      }),
      entry("LAB-302", "Lipid panel", { patient: "PT-1043", date: dateAt(), status: "Pending" }),
    ],
    Pharmacy: [
      entry("MED-101", "Demo medication A", {
        kind: "Stock",
        quantity: "84",
        expiry: dateAt(180),
        batch: "B-110",
      }),
      entry("MED-102", "Demo medication B", {
        kind: "Stock",
        quantity: "12",
        expiry: dateAt(18),
        batch: "B-117",
      }),
      entry("RX-348", "Dispense order", {
        kind: "Order",
        patient: patientId,
        stock: "MED-101",
        quantity: "2",
        status: "Pending",
      }),
    ],
    Admissions: [
      entry("BED-A01", "Bed A-01", {
        kind: "Bed",
        ward: "General Ward",
        status: "Occupied",
        patient: "PT-1044",
        date: dateAt(-1),
      }),
      entry("BED-A02", "Bed A-02", { kind: "Bed", ward: "General Ward", status: "Available" }),
      entry("BED-B01", "Bed B-01", { kind: "Bed", ward: "Observation", status: "Available" }),
      entry("ADM-201", "Admission", {
        kind: "History",
        patient: "PT-1044",
        date: dateAt(-1),
        to: "Bed A-01",
        status: "Complete",
      }),
    ],
    Billing: [
      entry("INV-108", "Outpatient visit", {
        kind: "Bill",
        patient: patientId,
        date: dateAt(),
        total: "150000",
        paid: "150000",
        status: "Paid",
      }),
      entry("INV-109", "Diagnostic services", {
        kind: "Bill",
        patient: "PT-1043",
        date: dateAt(),
        total: "480000",
        paid: "120000",
        status: "Part paid",
      }),
      entry("INV-110", "Ward charges", {
        kind: "Bill",
        patient: "PT-1044",
        date: dateAt(),
        total: "750000",
        paid: "0",
        status: "Pending",
      }),
      entry("RC-108", "Payment receipt", {
        kind: "Receipt",
        bill: "INV-108",
        patient: patientId,
        date: dateAt(),
        amount: "150000",
        method: "Card",
        status: "Received",
      }),
      entry("RC-109", "Payment receipt", {
        kind: "Receipt",
        bill: "INV-109",
        patient: "PT-1043",
        date: dateAt(),
        amount: "120000",
        method: "UPI",
        status: "Received",
      }),
    ],
  };
}

export function visibleRows(db: Store, area: Area, role: Role) {
  if (role !== "Admin" && !roles[area].includes(role)) return [];
  return role !== "Patient"
    ? db[area]
    : db[area].filter(
        (row) =>
          row.data.patient === patientId && (area !== "Lab" || row.data.status === "Published"),
      );
}

export function summary(db: Store) {
  const beds = db.Admissions.filter((row) => row.data.kind === "Bed");
  const occupied = beds.filter((row) => row.data.status === "Occupied").length;
  const bills = db.Billing.filter((row) => row.data.kind === "Bill");
  const payments = db.Billing.filter((row) => row.data.kind === "Receipt");
  const revenue = payments.reduce((total, row) => total + Number(row.data.amount), 0);
  return {
    beds: beds.length,
    occupied,
    vacant: beds.length - occupied,
    revenue,
    outstanding: bills.reduce((total, row) => total + due(row), 0),
    payments,
  };
}

export function applyAction(
  db: Store,
  role: Role,
  action: Action,
  values: RecordData,
  targetId?: string,
) {
  const fail = (error: string) => ({ ok: false, error }) as const;
  if (!canAct(role, action)) return fail("This action isn’t available for your role.");
  const value = Object.fromEntries(Object.entries(values).map(([key, text]) => [key, text.trim()]));
  const store = { ...db };
  const next = (area: Area, prefix: string) => `${prefix}-${String(2010 + store[area].length)}`;
  const add = (area: Area, prefix: string, name: string, data: RecordData) => {
    store[area] = [...store[area], entry(next(area, prefix), name, data)];
  };
  const find = (area: Area, id?: string) => store[area].find((row) => row.id === id);
  const patch = (area: Area, id: string, data: RecordData) => {
    store[area] = store[area].map((row) =>
      row.id === id ? { ...row, data: { ...row.data, ...data } } : row,
    );
  };
  const profile = {
    email: value.email,
    phone: value.phone,
    dob: value.dob,
    blood: value.blood || "",
    allergies: value.allergies || "",
    emergency: value.emergency || "",
    insurance: value.insurance || "",
    conditions: value.conditions || "",
    address: value.address || "",
  };
  const patient = role === "Patient" ? patientId : value.patient;
  if (
    ["appointment", "consultation", "vitals", "labOrder", "admit", "bill"].includes(action) &&
    !find("Patients", patient)
  )
    return fail("Choose a patient from the directory.");
  if (
    [
      "user",
      "patient",
      "doctor",
      "labOrder",
      "stock",
      "bill",
      "editUser",
      "editDoctor",
      "editPatient",
    ].includes(action) &&
    !value.name
  )
    return fail("Enter a name or description.");
  switch (action) {
    case "editUser":
    case "user": {
      const email = value.email.toLowerCase();
      if (
        !demoRoles.some((role) => role === value.role && role !== "Patient") ||
        !email ||
        email === demoEmail("Patient")
      )
        return fail("Choose a staff role and a unique email address.");
      if (store.Users.some((row) => row.id !== targetId && row.data.email.toLowerCase() === email))
        return fail("This email is already in the user directory.");
      if (action === "editUser") {
        const staff = find("Users", targetId);
        if (
          !staff ||
          demoRoles.some(
            (role) => demoEmail(role) === staff.data.email || demoEmail(role) === email,
          )
        )
          return fail("Built-in demo accounts cannot be edited.");
        store.Users = store.Users.map((item) =>
          item === staff
            ? entry(item.id, value.name, { ...item.data, email, role: value.role })
            : item,
        );
      } else add("Users", "ST", value.name, { email, role: value.role, status: "Active" });
      break;
    }
    case "editPatient":
    case "editDoctor": {
      const area = action === "editPatient" ? "Patients" : "Doctors";
      const current = find(area, targetId);
      if (!current) return fail("Choose a profile.");
      if (area === "Patients" && (!value.dob || value.dob > dateAt()))
        return fail("Enter a valid date of birth.");
      if (area === "Doctors" && !value.specialty) return fail("Enter a specialty.");
      const data =
        area === "Patients"
          ? { ...current.data, ...profile }
          : { ...current.data, specialty: value.specialty };
      store[area] = store[area].map((item) =>
        item === current ? entry(item.id, value.name, data) : item,
      );
      break;
    }
    case "userStatus": {
      const row = find("Users", targetId);
      if (!row || row.data.email === demoEmail("Admin"))
        return fail("The built-in administrator must stay active.");
      patch("Users", row.id, { status: row.data.status === "Active" ? "Locked" : "Active" });
      break;
    }
    case "patient":
      if (value.dob > dateAt()) return fail("Date of birth cannot be in the future.");
      add("Patients", "PT", value.name, {
        ...profile,
        status: "Registered",
      });
      break;
    case "doctor":
    case "schedule": {
      if (
        !workPatterns.includes(value.days) ||
        !value.start ||
        !value.end ||
        Date.parse(`2000-01-01T${value.end}`) - Date.parse(`2000-01-01T${value.start}`) < 1800000
      )
        return fail("Enter working days and a shift of at least 30 minutes.");
      const schedule = { days: value.days, start: value.start, end: value.end };
      if (
        action === "schedule" &&
        db.Appointments.some(
          ({ data }) =>
            data.doctor === targetId &&
            data.status === "Confirmed" &&
            data.date >= dateAt() &&
            (!worksOn(value.days, data.date) ||
              data.time < value.start ||
              Date.parse(`2000-01-01T${data.time}`) + 1800000 >
                Date.parse(`2000-01-01T${value.end}`)),
        )
      )
        return fail("Reschedule conflicting appointments before changing working hours.");
      if (action === "doctor" && !value.specialty) return fail("Enter a specialty.");
      if (action === "doctor")
        add("Doctors", "DR", value.name, {
          specialty: value.specialty,
          ...schedule,
          status: "On roster",
        });
      else if (find("Doctors", targetId)) patch("Doctors", targetId!, schedule);
      else return fail("Select a doctor.");
      break;
    }
    case "reschedule":
    case "appointment": {
      const existing = action === "reschedule" ? find("Appointments", targetId) : undefined;
      if (
        action === "reschedule" &&
        (!existing ||
          existing.data.status !== "Confirmed" ||
          (role === "Patient" && existing.data.patient !== patientId))
      )
        return fail("This visit cannot be rescheduled.");
      const doctor = find("Doctors", value.doctor);
      if (!doctor || !value.date || !value.time) return fail("Choose a doctor, date and time.");
      const owner = existing?.data.patient ?? patient;
      const issue = slotIssue(db, doctor, owner, value.date, value.time, existing?.id);
      if (issue) return fail(issue);
      const visit = {
        patient: owner,
        doctor: doctor.id,
        date: value.date,
        time: value.time,
        status: "Confirmed",
      };
      if (existing) patch("Appointments", existing.id, visit);
      else add("Appointments", "AP", value.reason || "Clinic visit", visit);
      break;
    }
    case "noShow":
    case "complete":
    case "cancel": {
      const row = find("Appointments", targetId);
      if (
        !row ||
        row.data.status !== "Confirmed" ||
        (role === "Patient" && row.data.patient !== patientId)
      )
        return fail("This appointment can’t be changed.");
      patch("Appointments", row.id, {
        status: action === "noShow" ? "No-show" : action === "complete" ? "Completed" : "Cancelled",
      });
      break;
    }
    case "consultation": {
      if (!value.diagnosis) return fail("Enter a diagnosis or assessment.");
      const batch = find("Pharmacy", value.stock);
      if (
        value.stock &&
        (batch?.data.kind !== "Stock" ||
          batch.data.expiry < dateAt() ||
          !Number.isInteger(Number(value.quantity)) ||
          Number(value.quantity) < 1)
      )
        return fail("Enter a valid quantity for the prescription.");
      const id = next("Consultations", "CS");
      add("Consultations", "CS", "Consultation", {
        patient,
        diagnosis: value.diagnosis,
        subjective: value.subjective,
        objective: value.objective,
        plan: value.plan,
        followup: value.followup,
        notes: value.notes,
        date: dateAt(),
        status: "Complete",
        prescription: value.stock
          ? `${nameOf(store, "Pharmacy", value.stock)} × ${value.quantity}`
          : "",
        lab: value.lab,
      });
      if (value.lab)
        add("Lab", "LAB", value.lab, {
          patient,
          date: dateAt(),
          consultation: id,
          status: "Pending",
        });
      if (value.stock)
        add("Pharmacy", "RX", "Dispense order", {
          kind: "Order",
          patient,
          stock: value.stock,
          quantity: value.quantity,
          consultation: id,
          status: "Pending",
        });
      break;
    }
    case "vitals":
      if (!/^\d{2,3}\/\d{2,3}$/.test(value.pressure))
        return fail("Enter blood pressure in the format 120/80.");
      add("Nursing", "VT", "Vitals assessment", {
        ...value,
        patient,
        date: dateAt(),
        status: "Recorded",
      });
      break;
    case "labOrder":
      add("Lab", "LAB", value.name, { patient, date: dateAt(), status: "Pending" });
      break;
    case "reviewLab": {
      const lab = find("Lab", targetId);
      if (lab?.data.status !== "Pending" || !value.result)
        return fail("Enter a result for this pending order.");
      patch("Lab", lab.id, {
        result: value.result,
        reference: value.reference,
        flag: value.flag,
        status: "In review",
      });
      break;
    }
    case "result": {
      const lab = find("Lab", targetId);
      if (!lab || !["Pending", "In review"].includes(lab.data.status) || !value.result)
        return fail("Enter a result before publishing.");
      patch("Lab", lab.id, { status: "Published", result: value.result });
      break;
    }
    case "stock":
      if (
        !value.batch ||
        !value.expiry ||
        db.Pharmacy.some(
          (r) =>
            r.data.kind === "Stock" && r.data.batch.toLowerCase() === value.batch.toLowerCase(),
        )
      )
        return fail("Enter a unique batch code and expiry date.");
      if (!Number.isInteger(Number(value.quantity)) || Number(value.quantity) < 0)
        return fail("Enter a valid stock quantity.");
      add("Pharmacy", "MED", value.name, {
        kind: "Stock",
        batch: value.batch,
        quantity: value.quantity,
        expiry: value.expiry,
      });
      break;
    case "restock": {
      const row = find("Pharmacy", targetId);
      if (
        !row ||
        row.data.kind !== "Stock" ||
        !Number.isInteger(Number(value.quantity)) ||
        Number(value.quantity) <= 0
      )
        return fail("Enter a positive number of units.");
      patch("Pharmacy", row.id, {
        quantity: String(Number(row.data.quantity) + Number(value.quantity)),
      });
      break;
    }
    case "dispense": {
      const order = find("Pharmacy", targetId);
      const stock = find("Pharmacy", order?.data.stock);
      if (
        !order ||
        order.data.status !== "Pending" ||
        !stock ||
        stock.data.expiry < dateAt() ||
        Number(stock.data.quantity) < Number(order.data.quantity)
      )
        return fail("This order can’t be dispensed. Check stock quantity and expiry.");
      patch("Pharmacy", stock.id, {
        quantity: String(Number(stock.data.quantity) - Number(order.data.quantity)),
      });
      patch("Pharmacy", order.id, { status: "Dispensed", date: dateAt() });
      break;
    }
    case "admit":
    case "transfer":
    case "discharge": {
      const source = action === "admit" ? undefined : find("Admissions", targetId);
      const bed = action === "discharge" ? undefined : find("Admissions", value.bed);
      if (action !== "admit" && source?.data.status !== "Occupied")
        return fail("This bed is no longer occupied.");
      if (action !== "discharge" && bed?.data.status !== "Available")
        return fail("Choose an available bed.");
      if (
        action === "admit" &&
        store.Admissions.some(
          (row) => row.data.status === "Occupied" && row.data.patient === patient,
        )
      )
        return fail("This patient is already admitted.");
      const occupant = action === "admit" ? patient : source!.data.patient;
      if (source) patch("Admissions", source.id, { status: "Available", patient: "", date: "" });
      if (bed)
        patch("Admissions", bed.id, {
          status: "Occupied",
          patient: occupant,
          date: source?.data.date || dateAt(),
        });
      add(
        "Admissions",
        "ADM",
        action === "admit" ? "Admission" : action === "transfer" ? "Bed transfer" : "Discharge",
        {
          kind: "History",
          patient: occupant,
          date: dateAt(),
          from: source?.name ?? "",
          summary: value.summary,
          to: bed?.name ?? "",
          status: "Complete",
        },
      );
      break;
    }
    case "bill": {
      if (!/^\d+(\.\d{1,2})?$/.test(value.amount))
        return fail("Enter an amount with up to two decimal places.");
      const cents = Math.round(Number(value.amount) * 100);
      if (!Number.isSafeInteger(cents) || cents <= 0) return fail("Enter a valid bill amount.");
      add("Billing", "INV", value.name, {
        kind: "Bill",
        patient,
        date: dateAt(),
        total: String(cents),
        items: value.items,
        paid: "0",
        status: "Pending",
      });
      break;
    }
    case "refund": {
      const row = find("Billing", targetId);
      const bill = find("Billing", row?.data.bill);
      const amount = Math.round(Number(value.amount) * 100);
      if (
        !bill ||
        !row ||
        row.data.kind !== "Receipt" ||
        !value.reason ||
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        amount > +row.data.amount - Number(row.data.refunded || 0)
      )
        return fail("Enter a reason and an amount within the refundable balance.");
      const paid = +bill.data.paid - amount;
      patch("Billing", bill.id, { paid: String(paid), status: paid ? "Part paid" : "Pending" });
      patch("Billing", row.id, {
        refunded: String(Number(row.data.refunded || 0) + amount),
        status: "Refund issued",
      });
      add("Billing", "RF", "Refund", {
        kind: "Receipt",
        bill: bill.id,
        receipt: row.id,
        reason: value.reason,
        patient: bill.data.patient,
        date: dateAt(),
        amount: String(-amount),
        method: row.data.method,
        status: "Refunded",
      });
      break;
    }
    case "payment": {
      const row = find("Billing", targetId);
      if (!/^\d+(\.\d{1,2})?$/.test(value.amount))
        return fail("Enter an amount with up to two decimal places.");
      const cents = Math.round(Number(value.amount) * 100);
      if (
        !row ||
        row.data.kind !== "Bill" ||
        !Number.isSafeInteger(cents) ||
        cents <= 0 ||
        cents > due(row)
      )
        return fail("Enter an amount greater than zero and no more than the balance due.");
      if (!["Cash", "Card", "UPI"].includes(value.method)) return fail("Choose a payment method.");
      patch("Billing", row.id, {
        paid: String(Number(row.data.paid) + cents),
        status: cents === due(row) ? "Paid" : "Part paid",
      });
      add("Billing", "RC", "Payment receipt", {
        kind: "Receipt",
        bill: row.id,
        patient: row.data.patient,
        date: dateAt(),
        amount: String(cents),
        method: value.method,
        status: "Received",
      });
      break;
    }
  }
  return { ok: true, store } as const;
}
