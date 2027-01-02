import test from "node:test";
import assert from "node:assert/strict";
import { dispatchFinanceEvent } from "../server/d5-event-hooks.mjs";

function makeMockPool({ duplicate23505 = false, existingPayroll = false } = {}) {
  const queries = [];
  return {
    queries,
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("SELECT id FROM d5_finance_transactions")) {
        return { rows: existingPayroll ? [{ id: "FIN-PR-EXISTING" }] : [] };
      }
      if (duplicate23505 && sql.includes("INSERT INTO d5_charge_events")) {
        const err = new Error("duplicate key");
        err.code = "23505";
        throw err;
      }
      return { rows: [] };
    },
  };
}

test("D5 Event Hooks: D3_STOCK_TRANSFER is skipped and never creates a patient charge", async () => {
  const pool = makeMockPool();
  const res = await dispatchFinanceEvent(pool, {
    eventType: "D3_STOCK_TRANSFER",
    payload: { itemId: "ITM-1", quantity: 5 },
  });
  assert.equal(res.ok, true);
  assert.equal(res.action, "skipped");
  assert.equal(pool.queries.length, 0);
});

test("D5 Event Hooks: D1_DEPT_REF maps department reference cleanly", async () => {
  const pool = makeMockPool();
  const res = await dispatchFinanceEvent(pool, {
    eventType: "D1_DEPT_REF",
    payload: { id: 1, code: "CARD", name: "Cardiology" },
  });
  assert.equal(res.ok, true);
  assert.equal(res.action, "mapped");
  assert.equal(res.department.code, "CARD");
});

test("D5 Event Hooks: D2 clinical & D3 pharmacy events create charge events and handle 23505 duplicates", async () => {
  const pool = makeMockPool();
  const res = await dispatchFinanceEvent(pool, {
    eventType: "D2_OPD_CONSULTATION",
    payload: { id: "ORD-1", encounterId: "ENC-1", patientId: "PT-1", serviceCode: "CONS-OPD", amountPaise: 50000 },
  });
  assert.equal(res.ok, true);
  assert.equal(res.action, "created");

  const dupPool = makeMockPool({ duplicate23505: true });
  const dupRes = await dispatchFinanceEvent(dupPool, {
    eventType: "D3_PHARMACY_DISPENSE",
    payload: { id: "DISP-1", encounterId: "ENC-1", patientId: "PT-1", amountPaise: 12000 },
  });
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.action, "duplicate");
});

test("D5 Event Hooks: D4_PAYROLL_FINALIZED posts finance transaction and prevents duplicate posting", async () => {
  const pool = makeMockPool({ existingPayroll: false });
  const res = await dispatchFinanceEvent(pool, {
    eventType: "D4_PAYROLL_FINALIZED",
    payload: { id: "PR-2027-01", department: "Nursing", totalPaise: 250000 },
  });
  assert.equal(res.ok, true);
  assert.equal(res.action, "created");

  const dupPool = makeMockPool({ existingPayroll: true });
  const dupRes = await dispatchFinanceEvent(dupPool, {
    eventType: "D4_PAYROLL_FINALIZED",
    payload: { id: "PR-2027-01", department: "Nursing", totalPaise: 250000 },
  });
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.action, "duplicate");
});
