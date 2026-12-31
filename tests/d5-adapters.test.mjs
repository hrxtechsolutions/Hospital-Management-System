import test from "node:test";
import assert from "node:assert/strict";
import {
  adaptD1DepartmentRef,
  adaptD2ClinicalOrderToCharge,
  adaptD3InventoryIssueToCharge,
  adaptD4PayrollToFinanceTx,
} from "../server/d5-adapters.mjs";

test("D2 clinical order adapter normalizes approved order to D5 charge event", () => {
  const chg = adaptD2ClinicalOrderToCharge({ id: "ORD-1", encounter_id: "ENC-10", patient_id: "PT-5", status: "Approved", amountPaise: 75000 });
  assert.equal(chg.sourceType, "D2_CLINICAL_ORDER");
  assert.equal(chg.sourceId, "ORD-1");
  assert.equal(chg.encounterId, "ENC-10");
  assert.equal(chg.eventApproved, true);
  assert.equal(chg.amountPaise, 75000);
});

test("D3 inventory issue adapter marks unapproved issue as eventApproved=false", () => {
  const chg = adaptD3InventoryIssueToCharge({ id: "ISS-2", patient_id: "PT-5", status: "Draft", totalPaise: 12000 });
  assert.equal(chg.sourceType, "D3_INVENTORY_ISSUE");
  assert.equal(chg.eventApproved, false);
});

test("D4 payroll adapter maps payroll run to D5 Finance Expense", () => {
  const tx = adaptD4PayrollToFinanceTx({ id: "PAY-2026-12", department: "Nursing", totalPaise: 5000000 });
  assert.equal(tx.kind, "Expense");
  assert.equal(tx.category, "Payroll");
  assert.equal(tx.amountCents, 5000000);
});

test("D1 department adapter normalizes department reference", () => {
  const d = adaptD1DepartmentRef({ id: 12, name: "Cardiology" });
  assert.equal(d.code, "DEPT-12");
  assert.equal(d.name, "Cardiology");
});
