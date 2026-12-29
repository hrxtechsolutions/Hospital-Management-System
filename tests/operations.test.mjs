import assert from "node:assert/strict";
import test from "node:test";
import {
  seedWorkspace,
  seedOperations,
  deskNames,
  desks,
  updateDesk,
  canOpen,
  directoryOptions,
} from "../src/operations.ts";
import {
  applyAction,
  seedDemo,
  summary,
  visibleRows,
  patientId,
  due,
} from "../src/hospital-demo.ts";
import { demoRoles } from "../src/demo-auth.ts";

const db = seedWorkspace(),
  ops = seedOperations();
for (const name of deskNames) {
  test(`${name}: linked sample, role access and complete lifecycle`, () => {
    const { fields, states } = desks[name];
    const row = ops[name][0];
    for (const f of fields) {
      const options = directoryOptions(f, db, ops);
      if (options)
        assert.ok(
          options.some(([id]) => id === row.data[f]),
          f,
        );
    }
    for (const role of demoRoles) {
      if (!canOpen(role, name)) assert.equal(updateDesk(name, role, db, ops, {}, row.id).ok, false);
    }
    const values = Object.fromEntries(fields.map((f) => [f, row.data[f]]));
    const created = updateDesk(name, "Admin", db, { ...ops, [name]: [] }, values);
    assert.equal(created.ok, true, created.error);
    let records = created.ops;
    for (const status of states.slice(1)) {
      const result = updateDesk(
        name,
        "Admin",
        db,
        records,
        { Report: "Sample findings" },
        records[name][0].id,
      );
      assert.equal(result.ok, true, result.error);
      assert.equal(result.ops[name][0].data.status, status);
      records = result.ops;
    }
    assert.equal(updateDesk(name, "Admin", db, records, {}, records[name][0].id).ok, false);
  });
}
test("purchase orders update linked stock only on receipt", () => {
  const id = ops.Procurement[0].id;
  const approved = updateDesk("Procurement", "Pharmacy", db, ops, {}, id);
  assert.equal(approved.db.Pharmacy[1].data.quantity, "12");
  const received = updateDesk("Procurement", "Pharmacy", approved.db, approved.ops, {}, id);
  assert.equal(received.db.Pharmacy[1].data.quantity, "52");
  assert.equal(updateDesk("Procurement", "Pharmacy", received.db, received.ops, {}, id).ok, false);
});
test("patient cannot see results until verified", () => {
  const order = applyAction(db, "Doctor", "labOrder", { patient: patientId, name: "Test" }).store;
  const target = order.Lab.at(-1).id;
  const review = applyAction(order, "Lab", "reviewLab", { result: "Sample result" }, target).store;
  assert.equal(
    visibleRows(review, "Lab", "Patient").some((r) => r.id === target),
    false,
  );
  const release = applyAction(review, "Lab", "result", { result: "Verified" }, target).store;
  assert.equal(visibleRows(release, "Lab", "Patient").at(-1).data.result, "Verified");
});
test("refunds lower revenue, reopen the bill and cannot exceed the original payment", () => {
  const before = seedDemo(),
    receipt = before.Billing.find((r) => r.data.kind === "Receipt");
  const res = applyAction(
    before,
    "Cashier",
    "refund",
    { amount: "100.50", reason: "Correction" },
    receipt.id,
  );
  assert.equal(res.ok, true, res.error);
  const after = res.store;
  assert.equal(summary(after).revenue, summary(before).revenue - 10050);
  assert.equal(due(after.Billing.find((r) => r.id === receipt.data.bill)), 10050);
  assert.equal(
    applyAction(after, "Cashier", "refund", { amount: "1500", reason: "Correction" }, receipt.id)
      .ok,
    false,
  );
});
test("appointment sample has no duplicate IDs or occupied slots", () => {
  for (const records of Object.values(db))
    assert.equal(records.length, new Set(records.map((r) => r.id)).size);
  for (const field of ["patient", "doctor"]) {
    const slots = db.Appointments.filter((r) => r.data.status === "Confirmed").map(
      ({ data: d }) => `${d[field]}-${d.date}-${d.time}`,
    );
    assert.equal(new Set(slots).size, slots.length);
  }
});

test("queue check-out completes its appointment and duplicate check-in is blocked", () => {
  const visit = db.Appointments.find(
    (r) => r.id.startsWith("VIS-") && r.data.status === "Confirmed",
  );
  const fields = {
    Patient: visit.data.patient,
    Doctor: visit.data.doctor,
    "Visit reason": visit.name,
    visit: visit.id,
  };
  const checkIn = updateDesk("Visit queue", "Reception", db, ops, fields);
  const id = checkIn.ops["Visit queue"][0].id;
  assert.equal(updateDesk("Visit queue", "Reception", db, checkIn.ops, fields).ok, false);
  const visitStart = updateDesk("Visit queue", "Doctor", db, checkIn.ops, {}, id);
  const checkOut = updateDesk("Visit queue", "Reception", db, visitStart.ops, {}, id);
  assert.equal(checkOut.db.Appointments.find((r) => r.id === visit.id).data.status, "Completed");
});
