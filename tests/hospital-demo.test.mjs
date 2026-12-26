import assert from "node:assert/strict";
import test from "node:test";
import {
  applyAction,
  dateAt,
  due,
  patientId,
  pharmacyStatus,
  seedDemo,
  summary,
  visibleRows,
} from "../src/hospital-demo.ts";

function update(db, role, action, values, id) {
  const result = applyAction(db, role, action, values, id);
  assert.equal(result.ok, true, result.error);
  return result.store;
}

test("users, patient registration, and doctor schedule update the demo directory", () => {
  let db = seedDemo();
  db = update(db, "Admin", "user", {
    name: "Demo employee",
    email: "staff@example.test",
    role: "Lab",
  });
  db = update(db, "Admin", "userStatus", {}, db.Users.at(-1).id);
  assert.equal(db.Users.at(-1).data.status, "Locked");
  db = update(db, "Reception", "patient", {
    name: "Demo patient",
    dob: "2000-01-01",
    email: "",
    phone: "",
  });
  assert.equal(db.Patients.at(-1).name, "Demo patient");
  db = update(db, "Admin", "doctor", {
    name: "Demo doctor",
    specialty: "General",
    days: "Monday–Friday",
    start: "09:00",
    end: "16:00",
  });
  db = update(
    db,
    "Doctor",
    "schedule",
    { days: "Monday–Friday", start: "10:00", end: "16:00" },
    db.Doctors.at(-1).id,
  );
  assert.equal(db.Doctors.at(-1).data.start, "10:00");
  assert.equal(applyAction(db, "Patient", "userStatus", {}, "ST-101").ok, false);
});

test("appointments prevent overlapping slots, and patients can act only on their own visits", () => {
  let db = seedDemo();
  const slot = {
    patient: "PT-1043",
    doctor: "DR-001",
    date: db.Appointments[0].data.date,
    time: "09:15",
    reason: "Demo visit",
  };
  assert.match(applyAction(db, "Reception", "appointment", slot).error, /already booked/);
  assert.equal(applyAction(db, "Patient", "cancel", {}, "AP-202").ok, false);
  db = update(db, "Patient", "cancel", {}, "AP-201");
  db = update(db, "Patient", "appointment", slot);
  assert.equal(db.Appointments.at(-1).data.patient, patientId);
  assert.equal(
    visibleRows(db, "Appointments", "Patient").every((row) => row.data.patient === patientId),
    true,
  );
});

test("consultation creates orders, publication reaches the patient, dispensing adjusts stock, and nursing records vitals", () => {
  let db = seedDemo();
  db = update(db, "Doctor", "consultation", {
    patient: patientId,
    diagnosis: "Sample assessment",
    notes: "",
    lab: "Demo test",
    stock: "MED-101",
    quantity: "4",
  });
  const testId = db.Lab.at(-1).id;
  assert.equal(
    visibleRows(db, "Lab", "Patient").some((row) => row.id === testId),
    false,
  );
  db = update(db, "Lab", "result", { result: "Demo result" }, testId);
  assert.equal(visibleRows(db, "Lab", "Patient").at(-1).data.result, "Demo result");
  db = update(db, "Pharmacy", "dispense", {}, db.Pharmacy.at(-1).id);
  assert.equal(db.Pharmacy[0].data.quantity, "80");
  assert.equal(pharmacyStatus(db.Pharmacy[1]), "Expiring");
  db = update(db, "Nurse", "vitals", {
    patient: patientId,
    pressure: "120/80",
    pulse: "70",
    temperature: "36.8",
    oxygen: "98",
  });
  assert.equal(db.Nursing.at(-1).data.status, "Recorded");
});

test("admission, transfer, and discharge share one bed inventory", () => {
  let db = seedDemo();
  db = update(db, "Reception", "admit", { bed: "BED-A02", patient: patientId });
  assert.equal(summary(db).occupied, 2);
  assert.equal(applyAction(db, "Nurse", "transfer", { bed: "BED-A01" }, "BED-A02").ok, false);
  db = update(db, "Nurse", "transfer", { bed: "BED-B01" }, "BED-A02");
  assert.equal(summary(db).occupied, 2);
  db = update(db, "Nurse", "discharge", {}, "BED-B01");
  assert.equal(summary(db).occupied, 1);
  assert.equal(db.Admissions.at(-1).name, "Discharge");
});

test("part payments create receipts, update revenue, and reject overpayment", () => {
  let db = seedDemo();
  const startingRevenue = summary(db).revenue;
  db = update(db, "Cashier", "bill", { patient: patientId, name: "Demo visit", amount: "1250" });
  const id = db.Billing.at(-1).id;
  db = update(db, "Cashier", "payment", { amount: "500", method: "UPI" }, id);
  assert.equal(due(db.Billing.find((row) => row.id === id)), 75000);
  assert.equal(summary(db).revenue, startingRevenue + 50000);
  assert.equal(
    applyAction(db, "Cashier", "payment", { amount: "751", method: "Card" }, id).ok,
    false,
  );
  db = update(db, "Cashier", "payment", { amount: "750", method: "Cash" }, id);
  assert.equal(db.Billing.find((row) => row.id === id).data.status, "Paid");
  assert.equal(
    visibleRows(db, "Billing", "Patient").filter((row) => row.data.bill === id).length,
    2,
  );
});

import { slots, nextDay } from "../src/schedule.ts";
import { signIn, demoPassword } from "../src/demo-auth.ts";

test("slot picker removes conflicts, honours working days, and supports rescheduling", () => {
  const db = seedDemo();
  const doc = db.Doctors[0];
  const date = db.Appointments[0].data.date;
  const open = slots(db, doc, patientId, date);
  assert.equal(open.includes("09:00"), false);
  assert.equal(open.includes("15:30"), true);
  assert.equal(open.includes("16:00"), false);
  assert.deepEqual(slots(db, doc, patientId, nextDay("Sunday")), []);
  const visit = { doctor: doc.id, date, time: "09:30" };
  assert.equal(applyAction(db, "Patient", "reschedule", visit, "AP-202").ok, false);
  const moved = update(db, "Patient", "reschedule", visit, "AP-201");
  assert.equal(slots(moved, doc, patientId, date).includes("09:00"), true);
  assert.equal(
    applyAction(
      moved,
      "Doctor",
      "schedule",
      { start: "11:00", end: "16:00", days: "Monday–Friday" },
      doc.id,
    ).ok,
    false,
  );
  const completed = update(moved, "Doctor", "complete", {}, "AP-201");
  assert.equal(applyAction(completed, "Patient", "cancel", {}, "AP-201").ok, false);
});

test("staff creation, editing and locking affect demo sign-in", () => {
  const email = "demo@example.test";
  let db = update(seedDemo(), "Admin", "user", { name: "Taylor", email, role: "Nurse" });
  const id = db.Users.at(-1).id;
  assert.equal(signIn(email, demoPassword, {}, db.Users).role, "Nurse");
  db = update(db, "Admin", "editUser", { name: "Taylor", email, role: "Reception" }, id);
  assert.equal(signIn(email, demoPassword, {}, db.Users).role, "Reception");
  db = update(db, "Admin", "userStatus", {}, id);
  assert.equal(signIn(email, demoPassword, {}, db.Users).ok, false);
  db = update(db, "Admin", "userStatus", {}, id);
  assert.equal(signIn(email, demoPassword, {}, db.Users).ok, true);
});

test("role-specific profile changes preserve visit links and cannot reveal unrelated records", () => {
  const db = update(
    seedDemo(),
    "Reception",
    "editPatient",
    { name: "Example", phone: "555", email: "", dob: "1990-01-01" },
    patientId,
  );
  assert.equal(db.Patients[0].name, "Example");
  assert.equal(db.Appointments[0].data.patient, db.Patients[0].id);
  assert.deepEqual(visibleRows(db, "Billing", "Lab"), []);
  assert.deepEqual(visibleRows(db, "Users", "Patient"), []);
  assert.equal(
    applyAction(db, "Patient", "editDoctor", { name: "Test", specialty: "Test" }, "DR-001").ok,
    false,
  );
});

test("reject duplicate batches, expired prescriptions, and invalid payment precision", () => {
  const stock = { name: "Demo", quantity: "8", expiry: dateAt(-1), batch: "expired" };
  const db = update(seedDemo(), "Pharmacy", "stock", stock);
  assert.equal(applyAction(db, "Pharmacy", "stock", stock).ok, false);
  assert.equal(
    applyAction(db, "Doctor", "consultation", {
      patient: patientId,
      diagnosis: "Demo",
      quantity: "1",
      stock: db.Pharmacy.at(-1).id,
    }).ok,
    false,
  );
  assert.equal(
    applyAction(db, "Cashier", "payment", { amount: "0.005", method: "UPI" }, "INV-109").ok,
    false,
  );
});
